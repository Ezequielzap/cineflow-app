import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  private authService = inject(AuthService);
  private router = inject(Router);

  // Modo: 'login' o 'registro'
  modo = signal<'login' | 'registro'>('login');

  // Campos vinculados al formulario con [(ngModel)]
  email = '';
  password = '';
  nombre = '';
  apellido = '';
  fechaNacimiento = '';
  tipoSangre = 'O+';
  colorOjos = 'Marrón';
  diasVacaciones = 14;

  // Opciones predefinidas
  readonly tiposSangre = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos = ['Marrón', 'Verde', 'Azul', 'Miel', 'Negro', 'Gris'];

  // Estados visuales con Signals
  cargando = signal<boolean>(false);
  errorMensaje = signal<string | null>(null);
  exitoMensaje = signal<string | null>(null);
  mostrarPassword = signal<boolean>(false);

  // Cambiar entre iniciar sesión y registrarse
  cambiarModo(nuevoModo: 'login' | 'registro') {
    this.modo.set(nuevoModo);
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.mostrarPassword.set(false);
  }

  // Alternar visualización de la contraseña (ojo)
  toggleMostrarPassword() {
    this.mostrarPassword.update(visible => !visible);
  }

  // Carga rápida de credenciales para testing y corrección de la cátedra
  cargarCredencialesDemo(tipo: 'CLIENTE' | 'EMPLEADO' | 'ADMIN') {
    this.modo.set('login');
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    if (tipo === 'CLIENTE') {
      this.email = 'ezequielzapata71@gmail.com';
      this.password = '';
    } else if (tipo === 'EMPLEADO') {
      this.email = 'ezequielempleado@gmail.com';
      this.password = 'Password123!';
    } else if (tipo === 'ADMIN') {
      this.email = 'ezequieladmin@gmail.com';
      this.password = 'Password123!';
    }
  }

  // Iniciar sesión con proveedores OAuth (Google o GitHub)
  async loginConOAuth(proveedor: 'google' | 'github') {
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.cargando.set(true);

    try {
      await this.authService.iniciarSesionConOAuth(proveedor);
    } catch (err: any) {
      this.errorMensaje.set(err.message || `Error al conectar con ${proveedor}.`);
      this.cargando.set(false);
    }
  }

  // Manejar el envío del formulario
  async onSubmit() {
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);

    if (!this.email || !this.password) {
      this.errorMensaje.set('Por favor, completá tu correo y contraseña.');
      return;
    }

    if (this.modo() === 'registro') {
      if (!this.nombre.trim() || !this.apellido.trim()) {
        this.errorMensaje.set('Por favor, ingresá tu nombre y apellido.');
        return;
      }
      if (!this.fechaNacimiento) {
        this.errorMensaje.set('Por favor, seleccioná tu fecha de nacimiento.');
        return;
      }
      if (this.password.length < 6) {
        this.errorMensaje.set('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (this.diasVacaciones === null || this.diasVacaciones === undefined || this.diasVacaciones < 0) {
        this.errorMensaje.set('Ingresá una cantidad válida de días de vacaciones.');
        return;
      }
    }

    this.cargando.set(true);

    try {
      if (this.modo() === 'login') {
        await this.authService.iniciarSesion(this.email, this.password);
        const rol = await this.authService.obtenerRol();
        if (rol === 'EMPLEADO') {
          this.router.navigate(['/empleado']);
        } else if (rol === 'ADMIN') {
          this.router.navigate(['/admin']);
        } else {
          this.router.navigate(['/']);
        }
      } else {
        await this.authService.registrarse({
          email: this.email.trim(),
          password: this.password,
          nombre: this.nombre.trim(),
          apellido: this.apellido.trim(),
          fechaNacimiento: this.fechaNacimiento,
          tipoSangre: this.tipoSangre,
          colorOjos: this.colorOjos,
          diasVacaciones: Number(this.diasVacaciones) || 14
        });
        this.exitoMensaje.set('Cuenta creada con éxito. Ya podés iniciar sesión.');
        this.modo.set('login');
        this.password = '';
      }
    } catch (err: any) {
      // Manejador de errores comunes de Supabase
      if (err.message?.includes('Invalid login credentials')) {
        this.errorMensaje.set('Correo o contraseña incorrectos.');
      } else if (err.message?.includes('User already registered')) {
        this.errorMensaje.set('Ya existe una cuenta registrada con este correo.');
      } else if (err.message?.includes('Email not confirmed')) {
        this.errorMensaje.set('El correo aún no fue confirmado en Supabase. Confirmalo en Authentication > Users o ejecutá el script en SQL Editor.');
      } else {
        this.errorMensaje.set(err.message || 'Ocurrió un error inesperado.');
      }
    } finally {
      this.cargando.set(false);
    }
  }
}