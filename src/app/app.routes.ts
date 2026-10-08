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
import { TerminalEmpleado } from './empleado/terminal-empleado/terminal-empleado';
import { AdminPanel } from './admin/admin-panel/admin-panel';
import { authGuard } from './core/guards/auth-guard';
import { empleadoGuard } from './core/guards/empleado.guard';
import { adminGuard } from './core/guards/admin.guard';

export const routes: Routes = [
    { path: '', component: Cartelera },
    { path: 'login', component: Login },
    { path: 'perfil', component: Perfil, canActivate: [authGuard] },
    { path: 'empleado', component: TerminalEmpleado, canActivate: [empleadoGuard] },
    { path: 'admin', component: AdminPanel, canActivate: [adminGuard] },
    { path: 'pelicula/:peliculaId', component: PeliculaDetail },
    { path: 'butacas/:funcionId', component: SalaButacas },
    { path: 'candy', component: CandyBar }, 
    { path: 'recompensas', component: Recompensas, canActivate: [authGuard] },
    { path: 'checkout', component: Checkout },   
    { path: 'confirmacion', component: Confirmacion },
    { path: '**', redirectTo: '' }
];
