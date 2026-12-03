import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AdminUser,
  AdminUserService,
  CreateAdminUserPayload,
} from '../../../core/services/admin-user.service';
import { AuthService, UserRole } from '../../../core/services/auth.service';
import { AppHeaderComponent } from '../../../shared/components/app-header/app-header.component';

export type AdminUserStatusFilter = 'all' | 'active' | 'disabled';

interface NewUserFormModel {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  age: string | number | null;
}

type NewUserFieldKey = 'name' | 'email' | 'password' | 'age';

const STATUS_BANNER_DURATION_MS = 4000;

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule, AppHeaderComponent],
  templateUrl: './admin-users.component.html',
  styleUrl: './admin-users.component.css',
})
export class AdminUsersComponent implements OnInit, OnDestroy {
  private adminUserService = inject(AdminUserService);
  private authService = inject(AuthService);
  private statusMessageTimer: ReturnType<typeof setTimeout> | null = null;

  // Exposed reactive state
  readonly currentUser = this.authService.currentUser;
  readonly isAdmin = this.authService.isAdmin;

  users = signal<AdminUser[]>([]);
  isLoading = signal<boolean>(false);
  error = signal<string | null>(null);
  statusMessage = signal<string | null>(null);

  // Create user panel state
  showCreateForm = signal<boolean>(false);
  isCreating = signal<boolean>(false);
  submittedCreateForm = signal<boolean>(false);
  touchedFields = signal<Record<NewUserFieldKey, boolean>>({
    name: false,
    email: false,
    password: false,
    age: false,
  });
  newUser = signal<NewUserFormModel>(this.getEmptyNewUserForm());

  // Filter state
  searchQuery = signal<string>('');
  roleFilter = signal<'all' | UserRole>('all');
  statusFilter = signal<AdminUserStatusFilter>('all');

  // Row action state
  savingUserId = signal<number | null>(null);

  // Inline field validation errors
  readonly nameError = computed<string | null>(() => {
    const raw = String(this.newUser().name ?? '');
    const trimmed = raw.trim();
    if (!trimmed) return 'Name must be at least 2 characters';
    if (trimmed.length < 2) return 'Name must be at least 2 characters';
    if (trimmed.length > 100) return 'Name must not exceed 100 characters';
    return null;
  });

  readonly emailError = computed<string | null>(() => {
    const trimmed = String(this.newUser().email ?? '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      return 'Valid email required';
    }
    return null;
  });

  readonly passwordError = computed<string | null>(() => {
    const password = String(this.newUser().password ?? '');
    const hasLetterAndNumber = /^(?=.*[A-Za-z])(?=.*\d).+$/.test(password);
    if (password.length < 8 || password.length > 50 || !hasLetterAndNumber) {
      return 'Min 8 chars, 1 letter, 1 number';
    }
    return null;
  });

  readonly ageError = computed<string | null>(() => {
    const ageVal = this.newUser().age;
    const rawAge = ageVal == null ? '' : String(ageVal).trim();
    if (rawAge === '') return null;

    const numericAge = Number(rawAge);
    if (!Number.isInteger(numericAge) || numericAge < 13 || numericAge > 120) {
      return 'Age must be 13–120';
    }
    return null;
  });

  readonly hasCreateFormErrors = computed<boolean>(() => {
    return Boolean(
      this.nameError() ||
        this.emailError() ||
        this.passwordError() ||
        this.ageError()
    );
  });

  // Derived counts & filtered list
  readonly totalCount = computed(() => this.users().length);
  readonly activeCount = computed(
    () => this.users().filter((u) => u.isActive).length
  );
  readonly disabledCount = computed(
    () => this.users().filter((u) => !u.isActive).length
  );
  readonly adminCount = computed(
    () => this.users().filter((u) => u.role === 'ADMIN').length
  );

  readonly filteredUsers = computed(() => {
    const term = this.searchQuery().trim().toLowerCase();
    const role = this.roleFilter();
    const status = this.statusFilter();

    return this.users().filter((user) => {
      if (role !== 'all' && user.role !== role) {
        return false;
      }

      if (status === 'active' && !user.isActive) {
        return false;
      }
      if (status === 'disabled' && user.isActive) {
        return false;
      }

      if (!term) return true;
      return (
        user.name.toLowerCase().includes(term) ||
        user.email.toLowerCase().includes(term) ||
        `#${user.id}`.includes(term) ||
        String(user.id).includes(term)
      );
    });
  });

  ngOnInit(): void {
    this.loadUsers();
  }

  ngOnDestroy(): void {
    if (this.statusMessageTimer) {
      clearTimeout(this.statusMessageTimer);
      this.statusMessageTimer = null;
    }
  }

  private setStatusBanner(
    message: string | null,
    autoDismissMs = STATUS_BANNER_DURATION_MS
  ): void {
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

  private getEmptyNewUserForm(): NewUserFormModel {
    return {
      name: '',
      email: '',
      password: '',
      role: 'USER',
      age: '',
    };
  }

  private resetCreateValidationState(): void {
    this.submittedCreateForm.set(false);
    this.touchedFields.set({
      name: false,
      email: false,
      password: false,
      age: false,
    });
  }

  markFieldTouched(field: NewUserFieldKey): void {
    this.touchedFields.update((curr) => ({ ...curr, [field]: true }));
  }

  shouldShowFieldError(field: NewUserFieldKey): boolean {
    if (!this.submittedCreateForm() && !this.touchedFields()[field]) {
      return false;
    }
    if (field === 'name') return Boolean(this.nameError());
    if (field === 'email') return Boolean(this.emailError());
    if (field === 'password') return Boolean(this.passwordError());
    if (field === 'age') return Boolean(this.ageError());
    return false;
  }

  updateNewUserField<K extends keyof NewUserFormModel>(
    field: K,
    value: NewUserFormModel[K]
  ): void {
    this.newUser.update((current) => ({ ...current, [field]: value }));
    if (
      field === 'name' ||
      field === 'email' ||
      field === 'password' ||
      field === 'age'
    ) {
      this.markFieldTouched(field);
    }
  }

  toggleCreateForm(): void {
    const nextState = !this.showCreateForm();
    this.showCreateForm.set(nextState);
    this.error.set(null);
    this.resetCreateValidationState();
    if (!nextState) {
      this.newUser.set(this.getEmptyNewUserForm());
    }
  }

  createUser(): void {
    if (this.isCreating()) return;

    this.submittedCreateForm.set(true);
    this.touchedFields.set({
      name: true,
      email: true,
      password: true,
      age: true,
    });

    if (this.hasCreateFormErrors()) {
      this.error.set(
        'Please fix the highlighted fields before creating the user.'
      );
      return;
    }

    const form = this.newUser();
    const trimmedName = String(form.name ?? '').trim();
    const trimmedEmail = String(form.email ?? '').trim();
    const rawAge = form.age == null ? '' : String(form.age).trim();
    const parsedAge = rawAge === '' ? undefined : Number(rawAge);

    const payload: CreateAdminUserPayload = {
      name: trimmedName,
      email: trimmedEmail,
      password: form.password,
      role: form.role,
      age: parsedAge,
    };

    this.isCreating.set(true);
    this.error.set(null);
    this.setStatusBanner(null);

    this.adminUserService.createUser(payload).subscribe({
      next: (created) => {
        this.isCreating.set(false);
        this.newUser.set(this.getEmptyNewUserForm());
        this.resetCreateValidationState();
        this.showCreateForm.set(false);
        this.setStatusBanner(
          `Created ${created.name} (${created.role}) account.`
        );

        if (created && created.id) {
          this.users.update((list) => [created, ...list]);
        } else {
          this.loadUsers();
        }
      },
      error: (err) => {
        this.isCreating.set(false);
        this.error.set(
          err.error?.error?.message ||
            err.error?.message ||
            'Could not create user.'
        );
      },
    });
  }

  loadUsers(): void {
    this.isLoading.set(true);
    this.error.set(null);

    this.adminUserService.getUsers({ page: 1, limit: 50 }).subscribe({
      next: ({ items }) => {
        this.users.set(items);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.error.set(
          err.error?.error?.message ||
            err.error?.message ||
            'Failed to load users.'
        );
      },
    });
  }

  onRoleFilterChange(value: string): void {
    this.roleFilter.set((value as 'all' | UserRole) || 'all');
  }

  onStatusFilterChange(value: string): void {
    this.statusFilter.set((value as AdminUserStatusFilter) || 'all');
  }

  isSelf(user: AdminUser): boolean {
    return this.currentUser()?.id === user.id;
  }

  canToggleStatus(user: AdminUser): boolean {
    if (this.isSelf(user)) return false;
    if (user.isActive && user.role === 'ADMIN') return false;
    return true;
  }

  toggleRole(user: AdminUser): void {
    if (this.isSelf(user) || this.savingUserId() !== null) return;

    const nextRole: UserRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
    this.savingUserId.set(user.id);
    this.error.set(null);
    this.setStatusBanner(null);

    this.adminUserService.updateRole(user.id, nextRole).subscribe({
      next: (updated) => {
        this.users.update((list) =>
          list.map((item) =>
            item.id === user.id ? { ...item, ...updated } : item
          )
        );
        this.savingUserId.set(null);
        this.setStatusBanner(
          `Updated ${user.name}'s role to ${updated.role}.`
        );
      },
      error: (err) => {
        this.savingUserId.set(null);
        this.error.set(
          err.error?.error?.message ||
            err.error?.message ||
            'Could not update user role.'
        );
      },
    });
  }

  toggleStatus(user: AdminUser): void {
    if (!this.canToggleStatus(user) || this.savingUserId() !== null) return;

    const nextActive = !user.isActive;
    this.savingUserId.set(user.id);
    this.error.set(null);
    this.setStatusBanner(null);

    this.adminUserService.updateStatus(user.id, nextActive).subscribe({
      next: (updated) => {
        this.users.update((list) =>
          list.map((item) =>
            item.id === user.id ? { ...item, ...updated } : item
          )
        );
        this.savingUserId.set(null);
        this.setStatusBanner(
          `${user.name}'s account is now ${updated.isActive ? 'active' : 'disabled'}.`
        );
      },
      error: (err) => {
        this.savingUserId.set(null);
        this.error.set(
          err.error?.error?.message ||
            err.error?.message ||
            'Could not update account status.'
        );
      },
    });
  }
}