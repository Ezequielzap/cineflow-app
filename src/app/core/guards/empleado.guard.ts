import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

export const empleadoGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si no está autenticado, va al login
  if (!rol) {
    return router.createUrlTree(['/login']);
  }

  // Si tiene rol EMPLEADO o ADMIN, tiene acceso
  if (rol === 'EMPLEADO' || rol === 'ADMIN') {
    return true;
  }

  // Si es un cliente regular, redirige a la portada
  return router.createUrlTree(['/']);
};
