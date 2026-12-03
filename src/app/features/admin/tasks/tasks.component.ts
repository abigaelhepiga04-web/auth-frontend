import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  signal,
  computed,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Task,
  TaskFilters,
  TaskPriority,
  TaskService,
  TaskStatus,
  UpdateTaskPayload,
} from '../../../core/services/task.service';
import {
  AdminUser,
  AdminUserService,
} from '../../../core/services/admin-user.service';
import { AuthService } from '../../../core/services/auth.service';
import { GeminiService } from '../../../core/services/gemini.service';
import { AppHeaderComponent } from '../../../shared/components/app-header/app-header.component';

export type TaskStatusFilter = 'all' | TaskStatus | 'disabled';
export type AccountStateFilter = 'all' | 'active' | 'disabled';

const AI_CLICK_COOLDOWN_MS = 1200;

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [CommonModule, FormsModule, AppHeaderComponent],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.css',
})
export class TasksComponent implements OnInit, OnDestroy {
  private taskService = inject(TaskService);
  private adminUserService = inject(AdminUserService);
  private authService = inject(AuthService);
  private geminiService = inject(GeminiService);

  private statusMessageTimer: ReturnType<typeof setTimeout> | null = null;
  private summaryCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  private polishCreateCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  private polishEditCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  private summaryCard = viewChild<ElementRef<HTMLElement>>('summaryCard');

  readonly tasks = this.taskService.tasks;
  readonly isLoading = this.taskService.isLoading;
  readonly error = this.taskService.error;
  readonly totalCount = this.taskService.totalCount;
  readonly pendingCount = this.taskService.pendingCount;
  readonly doneCount = this.taskService.doneCount;
  readonly disabledCount = computed(
    () => this.tasks().filter((t) => Boolean(t.isDisabled)).length
  );
  readonly currentUser = this.authService.currentUser;
  readonly isAdmin = this.authService.isAdmin;

  directoryUsers = signal<AdminUser[]>([]);
  statusMessage = signal<string | null>(null);

  statusFilter = signal<TaskStatusFilter>('all');
  priorityFilter = signal<'all' | TaskPriority>('all');
  userIdFilter = signal<string>('all');
  accountStateFilter = signal<AccountStateFilter>('all');
  searchQuery = signal<string>('');

  showCreateForm = signal<boolean>(false);
  isSubmitting = signal<boolean>(false);
  isPolishingCreate = signal<boolean>(false);
  isPolishCreateCoolingDown = signal<boolean>(false);
  newTitle = signal<string>('');
  newPriority = signal<TaskPriority>('medium');
  newDueDate = signal<string>('');
  newDescription = signal<string>('');
  newAssigneeId = signal<string>('');
  formError = signal<string | null>(null);

  editingTaskId = signal<number | null>(null);
  isPolishingEdit = signal<boolean>(false);
  isPolishEditCoolingDown = signal<boolean>(false);
  editTitle = signal<string>('');
  editPriority = signal<TaskPriority>('medium');
  editDueDate = signal<string>('');
  editDescription = signal<string>('');
  editStatus = signal<TaskStatus>('pending');
  editAssigneeId = signal<string>('');
  editFormError = signal<string | null>(null);
  savingTaskId = signal<number | null>(null);
  togglingDisabledId = signal<number | null>(null);

  // Summarize with AI state
  showSummary = signal<boolean>(false);
  isSummarizing = signal<boolean>(false);
  isSummaryCoolingDown = signal<boolean>(false);
  aiSummary = signal<string>('');

  readonly editingTask = computed<Task | null>(() => {
    const id = this.editingTaskId();
    if (id === null) return null;
    return this.tasks().find((t) => t.id === id) ?? null;
  });

  readonly assigneeOptions = computed(() => {
    const map = new Map<
      number,
      { id: number; name: string; email: string; role: string }
    >();

    for (const u of this.directoryUsers()) {
      map.set(u.id, {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
      });
    }

    for (const task of this.tasks()) {
      const owner = task.user;
      if (owner && !map.has(owner.id)) {
        map.set(owner.id, {
          id: owner.id,
          name: owner.name,
          email: owner.email,
          role: 'USER',
        });
      } else if (!owner && task.userId && !map.has(task.userId)) {
        map.set(task.userId, {
          id: task.userId,
          name: `User #${task.userId}`,
          email: '',
          role: 'USER',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  });

  readonly filteredTasks = computed(() => {
    const term = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();
    const priority = this.priorityFilter();
    const userId = this.userIdFilter();
    const accountState = this.accountStateFilter();

    return this.tasks().filter((t) => {
      if (status === 'disabled' && !t.isDisabled) {
        return false;
      }
      if (
        (status === 'pending' || status === 'done') &&
        (t.isDisabled || t.status !== status)
      ) {
        return false;
      }

      if (priority !== 'all' && t.priority !== priority) {
        return false;
      }

      if (this.isAdmin()) {
        if (
          userId !== 'all' &&
          String(t.userId ?? t.user?.id ?? '') !== userId
        ) {
          return false;
        }
        if (accountState === 'active' && t.user && t.user.isActive === false) {
          return false;
        }
        if (accountState === 'disabled' && t.user && t.user.isActive === true) {
          return false;
        }
      }

      if (!term) return true;
      const ownerName = t.user?.name?.toLowerCase() ?? '';
      const ownerEmail = t.user?.email?.toLowerCase() ?? '';

      return (
        t.title.toLowerCase().includes(term) ||
        (t.description ? t.description.toLowerCase().includes(term) : false) ||
        ownerName.includes(term) ||
        ownerEmail.includes(term) ||
        `#${t.id}`.includes(term)
      );
    });
  });

  ngOnInit(): void {
    this.loadTasks();
    if (this.isAdmin()) {
      this.loadDirectoryUsers();
    }
  }

  ngOnDestroy(): void {
    if (this.statusMessageTimer) {
      clearTimeout(this.statusMessageTimer);
      this.statusMessageTimer = null;
    }
    if (this.summaryCooldownTimer) {
      clearTimeout(this.summaryCooldownTimer);
      this.summaryCooldownTimer = null;
    }
    if (this.polishCreateCooldownTimer) {
      clearTimeout(this.polishCreateCooldownTimer);
      this.polishCreateCooldownTimer = null;
    }
    if (this.polishEditCooldownTimer) {
      clearTimeout(this.polishEditCooldownTimer);
      this.polishEditCooldownTimer = null;
    }
  }

  private startCooldown(
    flag: { set: (val: boolean) => void },
    existingTimer: ReturnType<typeof setTimeout> | null,
    assignTimer: (timer: ReturnType<typeof setTimeout> | null) => void
  ): void {
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    flag.set(true);
    const nextTimer = setTimeout(() => {
      flag.set(false);
      assignTimer(null);
    }, AI_CLICK_COOLDOWN_MS);
    assignTimer(nextTimer);
  }

  private setStatusBanner(message: string | null, autoDismissMs = 4000): void {
    if (this.statusMessageTimer) {
      clearTimeout(this.statusMessageTimer);
      this.statusMessageTimer = null;
    }

    this.statusMessage.set(message);

    if (message && autoDismissMs > 0) {
      this.statusMessageTimer = setTimeout(() => {
        this.statusMessage.set(null);
        this.statusMessageTimer = null;
      }, autoDismissMs);
    }
  }

  private getDefaultAssigneeId(): string {
    const options = this.assigneeOptions();
    const currentId = this.currentUser()?.id;
    if (
      currentId !== undefined &&
      currentId !== null &&
      options.some((opt) => opt.id === currentId)
    ) {
      return String(currentId);
    }
    if (currentId !== undefined && currentId !== null) {
      return String(currentId);
    }
    return options[0] ? String(options[0].id) : '';
  }

  private loadDirectoryUsers(): void {
    this.adminUserService.getUsers({ page: 1, limit: 100 }).subscribe({
      next: ({ items }) => {
        this.directoryUsers.set(items);
        if (this.isAdmin() && !this.newAssigneeId()) {
          this.newAssigneeId.set(this.getDefaultAssigneeId());
        }
      },
      error: () => {},
    });
  }

  private buildTaskFilters(): TaskFilters {
    const currentStatus = this.statusFilter();
    const apiStatus: 'all' | TaskStatus =
      currentStatus === 'disabled' ? 'all' : currentStatus;

    const filters: TaskFilters = {
      status: apiStatus,
      priority: this.priorityFilter(),
    };

    if (this.isAdmin()) {
      const selectedUserId = this.userIdFilter();
      filters.userId =
        selectedUserId === 'all' ? 'all' : Number(selectedUserId);
      filters.accountState = this.accountStateFilter();
    }

    return filters;
  }

  loadTasks(): void {
    this.taskService.getTasks(this.buildTaskFilters()).subscribe();
  }

  refreshTasks(): void {
    if (this.isLoading()) return;
    this.setStatusBanner(null);
    this.loadTasks();
    if (this.isAdmin()) {
      this.loadDirectoryUsers();
    }
  }

  onStatusFilterChange(value: string): void {
    this.statusFilter.set((value as TaskStatusFilter) || 'all');
    this.loadTasks();
  }

  onPriorityFilterChange(value: string): void {
    this.priorityFilter.set((value as 'all' | TaskPriority) || 'all');
    this.loadTasks();
  }

  onUserIdFilterChange(value: string): void {
    this.userIdFilter.set(value || 'all');
    this.loadTasks();
  }

  onAccountStateFilterChange(value: string): void {
    this.accountStateFilter.set((value as AccountStateFilter) || 'all');
    this.loadTasks();
  }

  /**
   * Summarizes the currently visible/filtered tasks using GeminiService
   * for both User and Admin views.
   */
  summarizeWithAi(scrollToCard = false): void {
    if (this.isSummarizing() || this.isSummaryCoolingDown()) return;

    const alreadyOpen = this.showSummary();
    const tasksToSummarize = this.filteredTasks();
    this.showSummary.set(true);
    this.isSummarizing.set(true);

    if (scrollToCard || alreadyOpen) {
      queueMicrotask(() => {
        this.summaryCard()?.nativeElement.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      });
    }

    const finishRequest = () => {
      this.isSummarizing.set(false);
      this.startCooldown(
        this.isSummaryCoolingDown,
        this.summaryCooldownTimer,
        (t) => (this.summaryCooldownTimer = t)
      );
    };

    this.geminiService
      .summarizeTasks(tasksToSummarize, this.isAdmin())
      .subscribe({
        next: (summaryText) => {
          this.aiSummary.set(summaryText);
          finishRequest();
        },
        error: () => {
          this.aiSummary.set(
            'Unable to generate a summary right now. Please try again.'
          );
          finishRequest();
        },
      });
  }

  dismissSummary(): void {
    this.showSummary.set(false);
  }

  polishCreateDescription(): void {
    if (this.isPolishingCreate() || this.isPolishCreateCoolingDown()) return;

    const title = this.newTitle().trim();
    const description = this.newDescription().trim();

    if (!title && !description) {
      this.formError.set(
        'Enter a task title or draft description first to use AI Polish Description.'
      );
      return;
    }

    this.formError.set(null);
    this.isPolishingCreate.set(true);

    const finishRequest = () => {
      this.isPolishingCreate.set(false);
      this.startCooldown(
        this.isPolishCreateCoolingDown,
        this.polishCreateCooldownTimer,
        (t) => (this.polishCreateCooldownTimer = t)
      );
    };

    this.geminiService
      .polishTaskDescription({
        title,
        description,
        priority: this.newPriority(),
      })
      .subscribe({
        next: (polished) => {
          if (polished) {
            this.newDescription.set(polished);
          }
          finishRequest();
        },
        error: () => {
          finishRequest();
          this.formError.set('Could not polish description right now.');
        },
      });
  }

  polishEditDescription(): void {
    if (this.isPolishingEdit() || this.isPolishEditCoolingDown()) return;

    const title = this.editTitle().trim();
    const description = this.editDescription().trim();

    if (!title && !description) {
      this.editFormError.set(
        'Enter a task title or draft description first to use AI Polish Description.'
      );
      return;
    }

    this.editFormError.set(null);
    this.isPolishingEdit.set(true);

    const finishRequest = () => {
      this.isPolishingEdit.set(false);
      this.startCooldown(
        this.isPolishEditCoolingDown,
        this.polishEditCooldownTimer,
        (t) => (this.polishEditCooldownTimer = t)
      );
    };

    this.geminiService
      .polishTaskDescription({
        title,
        description,
        priority: this.editPriority(),
      })
      .subscribe({
        next: (polished) => {
          if (polished) {
            this.editDescription.set(polished);
          }
          finishRequest();
        },
        error: () => {
          finishRequest();
          this.editFormError.set('Could not polish description right now.');
        },
      });
  }

  toggleCreateForm(): void {
    this.formError.set(null);
    this.setStatusBanner(null);
    this.editingTaskId.set(null);
    this.showCreateForm.update((v) => {
      const next = !v;
      if (next && !this.newAssigneeId()) {
        this.newAssigneeId.set(this.getDefaultAssigneeId());
      }
      return next;
    });
  }

  cancelCreate(): void {
    this.resetCreateForm();
    this.showCreateForm.set(false);
  }

  submitNewTask(): void {
    this.formError.set(null);
    this.setStatusBanner(null);

    const title = this.newTitle().trim();
    if (!title) {
      this.formError.set('Please enter a task title.');
      return;
    }

    let assigneeId: number | null = null;
    if (this.isAdmin()) {
      const parsedAssigneeId = Number(this.newAssigneeId());
      if (
        !this.newAssigneeId() ||
        Number.isNaN(parsedAssigneeId) ||
        parsedAssigneeId <= 0
      ) {
        this.formError.set('Please select a user to assign this task to.');
        return;
      }
      assigneeId = parsedAssigneeId;
    }

    this.isSubmitting.set(true);
    this.taskService
      .createTask({
        title,
        priority: this.newPriority(),
        dueDate: this.newDueDate() || null,
        description: this.newDescription().trim() || null,
        assigneeId,
      })
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.resetCreateForm();
          this.showCreateForm.set(false);
          this.setStatusBanner('Task created.');
          this.loadTasks();
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.formError.set(
            err.error?.error?.message ||
              err.error?.message ||
              'Could not create task.'
          );
        },
      });
  }

  startEdit(task: Task): void {
    if (task.isDisabled && !this.isAdmin()) return;

    this.showCreateForm.set(false);
    this.editFormError.set(null);
    this.isPolishingEdit.set(false);
    this.editingTaskId.set(task.id);
    this.editTitle.set(task.title);
    this.editPriority.set(task.priority);
    this.editDueDate.set(task.dueDate ? task.dueDate.slice(0, 10) : '');
    this.editDescription.set(task.description ?? '');
    this.editStatus.set(task.status);
    this.editAssigneeId.set(
      String(task.userId ?? task.user?.id ?? this.getDefaultAssigneeId())
    );
  }

  cancelEdit(): void {
    this.editingTaskId.set(null);
    this.editFormError.set(null);
    this.isPolishingEdit.set(false);
  }

  saveEdit(taskId: number): void {
    this.editFormError.set(null);
    this.setStatusBanner(null);

    const title = this.editTitle().trim();
    if (!title) {
      this.editFormError.set('Task title cannot be empty.');
      return;
    }

    const payload: UpdateTaskPayload = {
      title,
      priority: this.editPriority(),
      dueDate: this.editDueDate() || null,
      description: this.editDescription().trim() || null,
      status: this.editStatus(),
    };

    if (this.isAdmin() && this.editAssigneeId()) {
      const parsedId = Number(this.editAssigneeId());
      if (!Number.isNaN(parsedId) && parsedId > 0) {
        payload.userId = parsedId;
      }
    }

    this.savingTaskId.set(taskId);
    this.taskService.updateTask(taskId, payload).subscribe({
      next: () => {
        this.savingTaskId.set(null);
        this.editingTaskId.set(null);
        this.setStatusBanner('Task updated.');
        this.loadTasks();
      },
      error: (err) => {
        this.savingTaskId.set(null);
        this.editFormError.set(
          err.error?.error?.message ||
            err.error?.message ||
            'Could not update task.'
        );
      },
    });
  }

  toggleStatus(task: Task): void {
    if (task.isDisabled && !this.isAdmin()) return;

    this.setStatusBanner(null);
    const nextStatus: TaskStatus = task.status === 'done' ? 'pending' : 'done';
    this.savingTaskId.set(task.id);

    this.taskService.updateTask(task.id, { status: nextStatus }).subscribe({
      next: () => {
        this.savingTaskId.set(null);
        this.setStatusBanner(
          nextStatus === 'done' ? 'Task marked as done.' : 'Task reopened.'
        );
        this.loadTasks();
      },
      error: (err) => {
        this.savingTaskId.set(null);
        this.setStatusBanner(
          err.error?.error?.message ||
            err.error?.message ||
            'Could not update task status.'
        );
      },
    });
  }

  toggleTaskDisabled(task: Task): void {
    if (!this.isAdmin()) return;

    this.setStatusBanner(null);
    const nextDisabled = !Boolean(task.isDisabled);
    this.togglingDisabledId.set(task.id);

    this.taskService
      .updateTask(task.id, { isDisabled: nextDisabled })
      .subscribe({
        next: () => {
          this.togglingDisabledId.set(null);
          this.setStatusBanner(
            nextDisabled ? 'Task disabled.' : 'Task enabled.'
          );
          this.loadTasks();
        },
        error: (err) => {
          this.togglingDisabledId.set(null);
          this.setStatusBanner(
            err.error?.error?.message ||
              err.error?.message ||
              'Could not update task state.'
          );
        },
      });
  }

  private resetCreateForm(): void {
    this.newTitle.set('');
    this.newPriority.set('medium');
    this.newDueDate.set('');
    this.newDescription.set('');
    this.newAssigneeId.set(this.getDefaultAssigneeId());
    this.formError.set(null);
    this.isPolishingCreate.set(false);
  }
}