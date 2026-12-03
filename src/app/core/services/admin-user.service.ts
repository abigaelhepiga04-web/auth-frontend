import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse, User, UserRole } from './auth.service';

export interface AdminUser extends User {
  isVerified?: boolean;
  age?: number | null;
  updatedAt?: string;
}

export interface CreateAdminUserPayload {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  age?: number | null;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedUsersResponse {
  items: AdminUser[];
  meta: PaginationMeta;
}

@Injectable({
  providedIn: 'root',
})
export class AdminUserService {
  private http = inject(HttpClient);
  private usersUrl = `${environment.apiUrl}/users`;

  getUsers(options?: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: 'ASC' | 'DESC';
  }): Observable<PaginatedUsersResponse> {
    const params = new HttpParams()
      .set('page', String(options?.page ?? 1))
      .set('limit', String(options?.limit ?? 50))
      .set('sort', options?.sort ?? 'createdAt')
      .set('order', options?.order ?? 'DESC');

    return this.http
      .get<ApiResponse<AdminUser[]> & { meta?: PaginationMeta }>(this.usersUrl, {
        params,
      })
      .pipe(
        map((res) => ({
          items: res.data ?? [],
          meta: res.meta ?? {
            total: res.data?.length ?? 0,
            page: options?.page ?? 1,
            limit: options?.limit ?? 50,
            totalPages: 1,
          },
        }))
      );
  }

  createUser(payload: CreateAdminUserPayload): Observable<AdminUser> {
    const body: CreateAdminUserPayload = {
      name: payload.name.trim(),
      email: payload.email.trim(),
      password: payload.password,
      role: payload.role ?? 'USER',
    };

    if (
      payload.age !== null &&
      payload.age !== undefined &&
      !Number.isNaN(payload.age)
    ) {
      body.age = Number(payload.age);
    }

    return this.http
      .post<ApiResponse<AdminUser>>(this.usersUrl, body)
      .pipe(map((res) => res.data!));
  }

  updateRole(userId: number, role: UserRole): Observable<AdminUser> {
    return this.http
      .patch<ApiResponse<AdminUser>>(`${this.usersUrl}/${userId}/role`, { role })
      .pipe(map((res) => res.data!));
  }

  updateStatus(userId: number, isActive: boolean): Observable<AdminUser> {
    return this.http
      .patch<ApiResponse<AdminUser>>(`${this.usersUrl}/${userId}/status`, {
        isActive,
      })
      .pipe(map((res) => res.data!));
  }
}