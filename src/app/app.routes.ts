import { Routes } from '@angular/router';
import { Cartelera } from './peliculas/cartelera/cartelera';
import { PeliculaDetail } from './peliculas/pelicula-detail/pelicula-detail';
import { SalaButacas } from './peliculas/sala-butacas/sala-butacas';
import { CandyBar } from './compras/candy-bar/candy-bar';
import { Checkout } from './compras/checkout/checkout';
import { Confirmacion } from './compras/confirmacion/confirmacion';
import { Recompensas } from './compras/recompensas/recompensas';
import { Login } from './auth/login/login';
import { Perfil } from './auth/perfil/perfil';
import { AdminPanel } from './admin/admin-panel/admin-panel';
import { authGuard } from './core/guards/auth-guard';
import { adminGuard } from './core/guards/admin.guard';
import { clienteGuard } from './core/guards/cliente.guard';

// Definicion de rutas declarativas del enrutador de Angular.
// Protegidas mediante Functional Guards segun rol:
// - adminGuard: Restringe el acceso exclusivamente a usuarios con rol ADMIN.
// - authGuard: Exige sesion activa autenticada.
// - clienteGuard: Evita que empleados o administradores naveguen por la tienda publica.
export const routes: Routes = [
    { path: '', component: Cartelera, canActivate: [clienteGuard] },
    { path: 'login', component: Login },
    { path: 'perfil', component: Perfil, canActivate: [authGuard] },
    { path: 'empleado', redirectTo: 'perfil', pathMatch: 'full' },
    { path: 'admin', component: AdminPanel, canActivate: [adminGuard] },
    { path: 'pelicula/:peliculaId', component: PeliculaDetail, canActivate: [clienteGuard] },
    { path: 'butacas/:funcionId', component: SalaButacas, canActivate: [clienteGuard] },
    { path: 'candy', component: CandyBar, canActivate: [clienteGuard] }, 
    { path: 'recompensas', component: Recompensas, canActivate: [authGuard, clienteGuard] },
    { path: 'checkout', component: Checkout, canActivate: [clienteGuard] },   
    { path: 'confirmacion', component: Confirmacion, canActivate: [clienteGuard] },
    { path: '**', redirectTo: '' }
];
