import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Task, TaskPriority } from './task.service';

export interface PolishDescriptionInput {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
}

interface AiTextResponse {
  summary?: string;
  polishedDescription?: string;
  text?: string;
}

@Injectable({
  providedIn: 'root',
})
export class GeminiService {
  private http = inject(HttpClient);

  // Uses environment.apiUrl (or environment.baseUrl) if defined, otherwise relative '/api'
  private readonly apiBaseUrl = this.resolveApiBaseUrl();

  private resolveApiBaseUrl(): string {
    const envObj = environment as typeof environment & {
      apiUrl?: string;
      baseUrl?: string;
    };
    const raw = (envObj.apiUrl ?? envObj.baseUrl ?? '/api').trim();
    return raw.replace(/\/+$/, '');
  }

  /**
   * Calls backend POST /ai/summarize (which reads GEMINI_API_KEY from backend .env).
   * Falls back to a local summary if the backend route isn't reachable yet or fails.
   */
  summarizeTasks(tasks: Task[], isAdmin: boolean): Observable<string> {
    const fallback = this.buildLocalSummary(tasks, isAdmin);

    const compactTasks = tasks.slice(0, 40).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate ?? null,
      isDisabled: Boolean(t.isDisabled),
      assignee: t.user?.name ?? (t.userId ? `User #${t.userId}` : undefined),
    }));

    return this.http
      .post<AiTextResponse>(`${this.apiBaseUrl}/ai/summarize`, {
        tasks: compactTasks,
        isAdmin,
      })
      .pipe(
        map((res) => (res.summary ?? res.text ?? '').trim() || fallback),
        catchError(() => of(fallback))
      );
  }

  /**
   * Calls backend POST /ai/polish-description (which reads GEMINI_API_KEY from backend .env).
   * Falls back to a local polish if the backend route isn't reachable yet or fails.
   */
  polishTaskDescription(input: PolishDescriptionInput): Observable<string> {
    const title = (input.title ?? '').trim();
    const description = (input.description ?? '').trim();
    const priority = input.priority ?? 'medium';
    const fallback = this.buildLocalPolishedDescription(
      title,
      description,
      priority
    );

    return this.http
      .post<AiTextResponse>(`${this.apiBaseUrl}/ai/polish-description`, {
        title,
        description,
        priority,
      })
      .pipe(
        map(
          (res) => (res.polishedDescription ?? res.text ?? '').trim() || fallback
        ),
        catchError(() => of(fallback))
      );
  }

  private buildLocalSummary(tasks: Task[], isAdmin: boolean): string {
    if (tasks.length === 0) {
      return 'There are no tasks in the current view to summarize.';
    }

    const active = tasks.filter((t) => !t.isDisabled);
    const pending = active.filter((t) => t.status === 'pending');
    const done = active.filter((t) => t.status === 'done');
    const disabled = tasks.filter((t) => Boolean(t.isDisabled));
    const highPending = pending.filter((t) => t.priority === 'high');

    const scope = isAdmin ? 'visible team task list' : 'personal task list';
    const first = pending[0] ?? active[0] ?? tasks[0];
    const assigneeLabel = first?.user?.name
      ? ` assigned to ${first.user.name}`
      : first?.userId
        ? ` assigned to User #${first.userId}`
        : '';
    const dueLabel = first?.dueDate
      ? ` due ${first.dueDate.slice(0, 10)}`
      : '';

    const focusSentence = first
      ? ` The immediate next focus is on "${first.title}" (${first.priority} priority${assigneeLabel}${dueLabel}).`
      : '';

    return (
      `The current ${scope} contains ${pending.length} pending item${
        pending.length === 1 ? '' : 's'
      }, ${done.length} completed item${
        done.length === 1 ? '' : 's'
      }, and ${disabled.length} disabled item${
        disabled.length === 1 ? '' : 's'
      }` +
      (highPending.length > 0
        ? ` (${highPending.length} high-priority pending).`
        : '.') +
      focusSentence
    );
  }

  private buildLocalPolishedDescription(
    title: string,
    description: string,
    priority: TaskPriority
  ): string {
    const source = description || title;
    const normalized =
      source.charAt(0).toUpperCase() + source.slice(1).replace(/[.!?]+$/, '');

    if (title && description) {
      return `${normalized}. Complete "${title}" (${priority} priority) and verify that all expected requirements are met.`;
    }
    if (title) {
      return `Complete "${title}" (${priority} priority), confirm required details/inputs, and verify the final result before marking done.`;
    }
    return `${normalized}.`;
  }
}