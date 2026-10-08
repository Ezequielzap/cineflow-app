import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

export const clienteGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si es empleado, redirige directamente a su terminal de control QR en /perfil
  if (rol === 'EMPLEADO') {
    return router.createUrlTree(['/perfil']);
  }

  // Si es administrador, redirige al panel de administración
  if (rol === 'ADMIN') {
    return router.createUrlTree(['/admin']);
  }

  // Visitantes no autenticados y clientes regulares tienen acceso al portal de cartelera y compras
  return true;
};
