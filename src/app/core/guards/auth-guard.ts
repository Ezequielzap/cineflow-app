import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

export const authGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  await authService.esperarSesion();

  // Si el usuario ya está autenticado, lo dejamos pasar
  if (authService.estaAutenticado()) {
    return true;
  }

  // Si no está autenticado, lo redirigimos a la pantalla de login
  return router.createUrlTree(['/login']);
};