import { Component, signal, inject, computed } from '@angular/core';
import { Router, NavigationEnd, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from './core/services/auth';

@Component({
  imports: [RouterOutlet, RouterLink],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('frontend');
  readonly authService = inject(AuthService);
  private router = inject(Router);

  // Detecta la ruta actual de la aplicación
  readonly rutaActual = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    {
      initialValue: typeof window !== 'undefined' ? window.location.pathname : '/'
    }
  );

  // Oculta el header si estamos en la vista de login
  readonly mostrarHeader = computed(() => {
    const url = this.rutaActual();
    return !url?.startsWith('/login');
  });
}
