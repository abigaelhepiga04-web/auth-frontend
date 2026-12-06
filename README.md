# AuthFrontend - Build Angular 21 Auth Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.0.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.


## Features

1. **Reactive Authentication Forms:** Built with Angular `ReactiveFormsModule` and client-side validation for login, registration (including password confirmation and strength rules), forgot password, and reset password.
2. **Signals State Management (`AuthService`):** Uses `signal()` and `computed()` to track authentication status, current user details, loading indicators, and error messages, backed by `localStorage` persistence.
3. **Automatic Token & Error Handling:** Uses functional HTTP interceptors (`authInterceptor` and `errorInterceptor`) to attach `Bearer` JWT tokens to outgoing requests and handle `401` / `403` responses centrally.
4. **Route Protection & Lazy Loading:** Uses `authGuard` and `guestGuard` alongside `loadComponent` lazy loading for `/auth/*`, `/reset-password`, `/verify-email`, and `/dashboard`.
5. **Complete Auth & Dashboard Flows:** Covers account registration, email verification via query token, password reset emails and token-based password updates, sign-out cleanup, and a protected dashboard displaying user profile information.

## Setup Instructions
Prerequisites
Node.js (v20 or v22 LTS) and npm
Angular CLI (npm install -g @angular/cli)
Running Node.js authentication backend on http://localhost:3000 with CORS configured for http://localhost:4200

1. Install Dependencies

```bash
cd auth-frontend
npm install
```
2. Configure Environments
Verify src/environments/environment.ts points to your backend API:

TypeScript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000/api',
  frontendUrl: 'http://localhost:4200',
};

Update src/environments/environment.prod.ts with your production API and frontend URLs before building for production.

3. Run the Application
Start the backend server in one terminal:

```bash
cd professional-boilerplate
npm run dev
```
Start the Angular development server in a second terminal:

```bash
cd auth-frontend
ng serve
```
Open http://localhost:4200 in your browser.


## Screenshots of each page

Register Page (/auth/register): ![Register Page](./screenshots/register.png)

Registration Success Page (/auth/register): ![Register Page](./screenshots/registration-success-page.png)

Ethereal Verify Your Email Page (/ethereal.email/message): ![Verify Your Email Page](./screenshots/ethereal-verify-email.png)

Verify Email Page (/verify-email): ![Verify Email Page](./screenshots/verify-email.png)

Login Page (/auth/login): ![Login Page](./screenshots/login.png)

Forgot Password Page (/auth/forgot-password): ![Forgot Password Page](./screenshots/forgot-password.png)

Ethereal Reset Your Password Page (/ethereal.email/message): ![Reset Your Password Page](./screenshots/ethereal-reset-password.png)

Reset Password Page (/reset-password): ![Reset Password Page](./screenshots/reset-password.png)

Reset Password Success Page (/reset-password): ![Reset Password Success Page](./screenshots/success-reset-password.png)

Dashboard Page (/dashboard): ![Dashboard Page](./screenshots/dashboard.png)


## Reflection Answers

1. What are the three main modern Angular features you used in this project? How do they improve the developer experience?

- Standalone components remove NgModule boilerplate and keep component dependencies explicit and easy to lazy-load.
- Signals (signal and computed) manage reactive UI state cleanly without manual subscription boilerplate.
- Built-in control flow (@if, @switch) makes template conditionals and state views clearer and more readable.

2. Explain the difference between Signals and RxJS. When would you use each?

Signals track synchronous state and derived values over time—best for UI state like isLoggedIn, currentUser, isLoading, and error messages.

RxJS handles asynchronous streams and events—best for HTTP requests (HttpClient), async operators (tap, map, catchError), and event streams.

3. Why is it important to have both an auth interceptor and an error interceptor?

authInterceptor automatically attaches Bearer tokens to outgoing requests so services and components don't repeat header logic.

errorInterceptor handles HTTP errors centrally (such as clearing auth and redirecting on 401, or logging 403 errors) for consistent error behavior across the app.

4. How do route guards improve security and user experience?

Security: authGuard blocks unauthenticated access to /dashboard, and guestGuard redirects logged-in users away from guest auth pages (while the backend still enforces real API authorization). UX: authGuard preserves the requested route in returnUrl so users return to where they intended after logging in.

5. What is lazy loading and why is it important for performance?

Lazy loading (loadComponent in app.routes.ts) splits routes into separate bundles loaded only when visited. This keeps the initial bundle smaller, speeds up first load, and avoids downloading unused feature code.

6. Explain the "single source of truth" principle in the context of your AuthService.

AuthService owns the auth signals (currentUser, token, isLoggedIn, isLoading, error) and localStorage sync in one place. Components read those signals and call service methods so all views stay in sync during login, errors, and logout.

7. What challenges did you face when connecting the Angular frontend to the Node.js backend? How did you solve them?

RouterLink error since RouterLink is not user within the template of dashboard.component.html

provideAnimations() in app.config.ts tries to load @angular/animations/browser, which isn't installed in auth-frontend. That throws a fatal startup error in the browser before Angular can render <app-root> and <router-outlet />, leaving only body's purple background from styles.css. 

Setup & runtime alignment: Ensuring environment.ts targeted http://localhost:3000/api, required packages/zone.js were loaded, and backend CORS allowed http://localhost:4200 resolved connection and startup issues.

Route mismatch on password reset: Aligning the frontend reset route with the backend's reset URL kept query tokens (?token=...) intact instead of hitting the wildcard redirect.


8. If you had to add a new feature (e.g., user profile editing), how would you approach it using the patterns you learned?

- Add profile types and an update method in AuthService (updating user signals/storage and relying on authInterceptor for the token).
- Create a standalone profile component using reactive forms and signals, and add a lazy-loaded authGuard-protected route in app.routes.ts.
- Wire it to the backend profile endpoint and rely on form validation and errorInterceptor for feedback and error handling.

9. What security considerations did you implement in the frontend (token storage, XSS prevention, etc.)?

Token storage: auth_token and current_user are stored in localStorage for reload persistence and cleared on logout or 401 responses, requiring XSS protection and trusted dependencies.

XSS & input handling: Angular automatically sanitizes template bindings/interpolation against XSS, while reactive form validators check inputs early alongside backend validation.

10. How does this Angular frontend demonstrate the "Integrative Programming" concepts from this course?

It connects an Angular SPA client to a Node.js authentication backend over HTTP/JSON—aligning DTOs/interfaces with API endpoints, sending bearer tokens, handling status codes and verification/reset links, and coordinating client state with server persistence.

# Angular 21 Auth Frontend

## Live Demo
- App: https://it312-ipt-app.vercel.app

## Features
- Login / Registration
- Email Verification
- Forgot / Reset Password
- Protected Dashboard
- JWT Token Management
- Reactive Forms
- Modern Angular (Standalone Components, Signals)

## Tech Stack
- Angular 21
- TypeScript
- RxJS
- Angular Router
- Reactive Forms
- Signals for state management

## Screenshots
[Add screenshots of each page]

Register Page (/auth/register): ![Register Page](./screenshots/register-a.png)

Registration Success Page (/auth/register): ![Register Page](./screenshots/registration-success-page-a.png)

Brevo Verify Your Email Page (/.email/message): ![Verify Your Email Page](./screenshots/brevo-verify-email.png)

Verify Email Page (/verify-email): ![Verify Email Page](./screenshots/verify-email-a.png)

Login Page (/auth/login): ![Login Page](./screenshots/login-a.png)

Forgot Password Page (/auth/forgot-password): ![Forgot Password Page](./screenshots/forgot-password-a.png)

Brevo Reset Your Password Page (/.email/message): ![Reset Your Password Page](./screenshots/brevo-reset-password.png)

Reset Password Page (/reset-password): ![Reset Password Page](./screenshots/reset-password-a.png)

Reset Password Success Page (/reset-password): ![Reset Password Success Page](./screenshots/success-reset-password-a.png)

Dashboard Page User (/dashboard): ![Dashboard Page](./screenshots/dashboard-user.png)

Task Page User (/dashboard): ![Task Page](./screenshots/task-page-user.png)

Dashboard Page Amin (/dashboard): ![Dashboard Page](./screenshots/dashboard-admin.png)

Task Page Admin (/dashboard): ![Task Page](./screenshots/task-page-admin.png)

User Management Page (/dashboard): ![User Management Page](./screenshots/user-management.png)

## Setup Instructions
1. Clone repository
2. Install dependencies: `npm install`
3. Update `src/environments/environment.ts` with your API URL
4. Start development server: `ng serve`
5. Open http://localhost:4200

## Deployment
- Deployed on Vercel
- Connects to backend API on Render
