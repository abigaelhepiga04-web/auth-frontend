import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse, UserRole } from './auth.service';

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'done';

export interface TaskOwner {
  id: number;
  name: string;
  email: string;
  role?: UserRole;
  isActive?: boolean;
}

export interface Task {
  id: number;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  isDisabled: boolean;
  dueDate: string | null;
  userId: number;
  user?: TaskOwner;
  createdAt: string;
  updatedAt: string;
}

export interface TaskFilters {
  status?: 'all' | TaskStatus;
  priority?: 'all' | TaskPriority;
  userId?: 'all' | number;
  accountState?: 'all' | 'active' | 'disabled';
  search?: string;
}

export interface CreateTaskPayload {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueDate?: string | null;
  assigneeId?: number | null;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueDate?: string | null;
  isDisabled?: boolean;
  userId?: number | null;
}

@Injectable({
  providedIn: 'root',
})
export class TaskService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/tasks`;

  // === SIGNALS (Reactive State) ===
  private tasksSignal = signal<Task[]>([]);
  private loadingSignal = signal<boolean>(false);
  private errorSignal = signal<string | null>(null);

  // === COMPUTED SIGNALS ===
  tasks = computed(() => this.tasksSignal());
  isLoading = computed(() => this.loadingSignal());
  error = computed(() => this.errorSignal());

  totalCount = computed(() => this.tasksSignal().length);
  pendingCount = computed(
    () => this.tasksSignal().filter((t) => t.status === 'pending').length
  );
  doneCount = computed(
    () => this.tasksSignal().filter((t) => t.status === 'done').length
  );

  // === METHODS ===

  getTasks(filters: TaskFilters = {}): Observable<Task[]> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    let params = new HttpParams();
    if (filters.status && filters.status !== 'all') {
      params = params.set('status', filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      params = params.set('priority', filters.priority);
    }
    if (filters.userId && filters.userId !== 'all') {
      params = params.set('userId', String(filters.userId));
    }
    if (filters.accountState && filters.accountState !== 'all') {
      params = params.set('accountState', filters.accountState);
    }
    if (filters.search && filters.search.trim()) {
      params = params.set('search', filters.search.trim());
    }

    return this.http.get<any>(this.apiUrl, { params }).pipe(
      map((res) => this.extractData<Task[]>(res) ?? []),
      tap({
        next: (list) => {
          this.tasksSignal.set(list);
          this.loadingSignal.set(false);
        },
        error: (err) => {
          this.loadingSignal.set(false);
          this.errorSignal.set(
            err.error?.error?.message || err.error?.message || 'Failed to load tasks'
          );
        },
      })
    );
  }

  createTask(payload: CreateTaskPayload): Observable<Task> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    const cleanedPayload: CreateTaskPayload = {
      title: payload.title.trim(),
      description: payload.description?.trim() ? payload.description.trim() : null,
      priority: payload.priority ?? 'medium',
      dueDate: payload.dueDate || null,
      ...(payload.assigneeId != null ? { assigneeId: payload.assigneeId } : {}),
    };

    return this.http.post<any>(this.apiUrl, cleanedPayload).pipe(
      map((res) => this.extractData<Task>(res)!),
      tap({
        next: (created) => {
          if (created) {
            this.tasksSignal.update((current) => [created, ...current]);
          }
          this.loadingSignal.set(false);
        },
        error: (err) => {
          this.loadingSignal.set(false);
          this.errorSignal.set(
            err.error?.error?.message || err.error?.message || 'Failed to create task'
          );
        },
      })
    );
  }

  updateTask(id: number, payload: UpdateTaskPayload): Observable<Task> {
    this.errorSignal.set(null);

    const cleanedPayload: UpdateTaskPayload = { ...payload };
    if (typeof cleanedPayload.title === 'string') {
      cleanedPayload.title = cleanedPayload.title.trim();
    }
    if (typeof cleanedPayload.description === 'string') {
      cleanedPayload.description = cleanedPayload.description.trim()
        ? cleanedPayload.description.trim()
        : null;
    }

    return this.http.patch<any>(`${this.apiUrl}/${id}`, cleanedPayload).pipe(
      map((res) => this.extractData<Task>(res)!),
      tap({
        next: (updated) => {
          if (updated) {
            this.tasksSignal.update((current) =>
              current.map((t) => (t.id === id ? { ...t, ...updated } : t))
            );
          }
        },
        error: (err) => {
          this.errorSignal.set(
            err.error?.error?.message || err.error?.message || 'Failed to update task'
          );
        },
      })
    );
  }

  clearError(): void {
    this.errorSignal.set(null);
  }

  // Supports both { success, data } and direct array/object responses
  private extractData<T>(res: ApiResponse<T> | T): T {
    if (res && typeof res === 'object' && 'data' in res) {
      return (res as ApiResponse<T>).data as T;
    }
    return res as T;
  }
}