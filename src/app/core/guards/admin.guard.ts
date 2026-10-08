import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

export const adminGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si no está autenticado, va al login
  if (!rol) {
    return router.createUrlTree(['/login']);
  }

  // Si es ADMIN, tiene acceso exclusivo
  if (rol === 'ADMIN') {
    return true;
  }

  // Si es empleado o cliente, redirige a su área correspondiente
  if (rol === 'EMPLEADO') {
    return router.createUrlTree(['/empleado']);
  }

  return router.createUrlTree(['/']);
};
