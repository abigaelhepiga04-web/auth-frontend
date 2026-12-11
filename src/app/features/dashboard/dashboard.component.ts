import { Component, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms'; 
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppHeaderComponent } from '../../shared/components/app-header/app-header.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AppHeaderComponent], 
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnDestroy {
  private authService = inject(AuthService);
  private messageTimeoutId: ReturnType<typeof setTimeout> | null = null;

  currentUser = this.authService.currentUser;
  isLoggedIn = this.authService.isLoggedIn;
  isAdmin = this.authService.isAdmin;

  verifyingSession = signal<boolean>(false);
  sessionStatusMessage = signal<string | null>(null);
  sessionStatusError = signal<string | null>(null);
  searchUrl = signal('');
  urlError = signal<string | null>(null);
  

  verifySession(): void {
    if (this.verifyingSession()) return;

    this.clearMessageTimeout();
    this.verifyingSession.set(true);
    this.sessionStatusMessage.set(null);
    this.sessionStatusError.set(null);

    this.authService.getCurrentUser().subscribe({
      next: () => {
        this.verifyingSession.set(false);
        this.sessionStatusMessage.set('Session verified with /api/auth/me');
        this.messageTimeoutId = setTimeout(() => {
          this.sessionStatusMessage.set(null);
          this.messageTimeoutId = null;
        }, 4000); // disappears after 4 seconds
      },
      error: (err) => {
        this.verifyingSession.set(false);
        this.sessionStatusError.set(
          err?.error?.error?.message ||
            err?.error?.message ||
            'Session verification failed with /api/auth/me'
        );
      },
    });
  }

  redirectToUrl(rawValue: string): void {
    const trimmed = rawValue.trim();
    this.urlError.set(null);

    if (!trimmed) {
      this.urlError.set('Please enter a URL first.');
      return;
    }

    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

    try {
      const parsed = new URL(withProtocol);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        this.urlError.set('Only http and https URLs are supported.');
        return;
      }

      this.searchUrl.set(parsed.toString());
      window.location.assign(parsed.toString());
    } catch {
      this.urlError.set('Please enter a valid URL (e.g. https://your-app.com).');
    }
  }

  logout(): void {
    this.authService.logout();
  }

  ngOnDestroy(): void {
    this.clearMessageTimeout();
  }

  private clearMessageTimeout(): void {
    if (this.messageTimeoutId !== null) {
      clearTimeout(this.messageTimeoutId);
      this.messageTimeoutId = null;
    }
  }
}