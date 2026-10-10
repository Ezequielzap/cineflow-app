import { Component, signal, inject, computed } from '@angular/core';
import { Router, NavigationEnd, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, tap } from 'rxjs';
import { AuthService } from './core/services/auth';
import { CompraStore } from './core/services/compra.store';

// Componente raiz de la aplicacion (Shell principal).
// Controla el enrutador principal, la visibilidad condicional del Navbar/Header
// y la limpieza automatica del carrito cuando el usuario navega a la portada.
@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('frontend');
  readonly authService = inject(AuthService);
  private router = inject(Router);
  readonly compraStore = inject(CompraStore);

  // Detecta la ruta actual de la aplicacion y resetea estado al volver al inicio
  readonly rutaActual = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      tap((event: NavigationEnd) => {
        const url = event.urlAfterRedirects || event.url;
        // Si el usuario regresa al inicio / cartelera, limpiamos cualquier seleccion previa de butacas
        if (url === '/' || url.startsWith('/?')) {
          this.compraStore.limpiarCarrito();
        }
        if (typeof window !== 'undefined') {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        }
      }),
      map(event => event.urlAfterRedirects || event.url)
    ),
    {
      initialValue: typeof window !== 'undefined' ? window.location.pathname : '/'
    }
  );

  // Oculta el header en login y durante el tunel de compra si hay tickets seleccionados
  readonly mostrarHeader = computed(() => {
    const url = this.rutaActual() || '';
    if (url.startsWith('/login')) return false;
    if (url.startsWith('/butacas')) return false;
    if (url.startsWith('/checkout')) return false;
    if (url.startsWith('/confirmacion')) return false;
    // En Candy Bar solo se oculta si es parte del flujo con butacas/funcion activa
    if (url.startsWith('/candy') && !!this.compraStore.funcion()) return false;
    return true;
  });
}
