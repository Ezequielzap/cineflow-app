import { Component, OnInit, OnDestroy, inject, signal, Input } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EmpleadoService, OrdenValidacionUI } from '../../core/services/empleado.service';
import { AuthService } from '../../core/services/auth';
import { Html5Qrcode } from 'html5-qrcode';

// Terminal operativa del personal de sala y confiteria (Empleado).
// Permite escanear codigos QR mediante la camara web del dispositivo (Html5Qrcode)
// o ingresar el codigo manual alfanumerico para contingencia.
// Realiza validaciones independientes para entrada a sala y retiro de confiteria (RN-13).
@Component({
  selector: 'app-terminal-empleado',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DatePipe],
  templateUrl: './terminal-empleado.html',
  styleUrl: './terminal-empleado.css'
})
export class TerminalEmpleado implements OnInit, OnDestroy {
  readonly empleadoService = inject(EmpleadoService);
  readonly authService = inject(AuthService);

  @Input() modoEmbed: boolean = false;

  codigoInput = signal<string>('');
  camaraActiva = signal<boolean>(false);
  errorCamara = signal<string | null>(null);
  procesandoAccion = signal<boolean>(false);

  private html5QrCode: Html5Qrcode | null = null;
  private readonly elementId = 'lector-qr-scanner';

  ngOnInit(): void {
    // Iniciar con el estado limpio
    this.empleadoService.limpiarSeleccion();
    // Iniciar la camara automaticamente si el navegador lo permite
    this.iniciarCamara();
  }

  ngOnDestroy(): void {
    this.detenerCamara();
  }

  // Iniciar escaner con la camara del dispositivo
  async iniciarCamara(): Promise<void> {
    this.errorCamara.set(null);
    try {
      if (!this.html5QrCode) {
        this.html5QrCode = new Html5Qrcode(this.elementId);
      }

      await this.html5QrCode.start(
        { facingMode: 'environment' }, // Preferir camara trasera en celulares
        {
          fps: 10,
          qrbox: { width: 260, height: 260 },
          aspectRatio: 1.0
        },
        (decodedText) => {
          this.onQrDetectado(decodedText);
        },
        () => {
          // Ignorar errores de frames individuales sin QR
        }
      );

      this.camaraActiva.set(true);
    } catch (err: any) {
      console.warn('No se pudo acceder a la camara:', err);
      this.camaraActiva.set(false);
      this.errorCamara.set('No se pudo acceder a la camara. Podes ingresar el codigo alfanumerico manualmente.');
    }
  }

  // Detener la camara
  async detenerCamara(): Promise<void> {
    if (this.html5QrCode && this.html5QrCode.isScanning) {
      try {
        await this.html5QrCode.stop();
        this.camaraActiva.set(false);
      } catch (e) {
        console.warn('Error al detener camara:', e);
      }
    }
  }

  // Callback cuando la camara detecta un codigo QR
  async onQrDetectado(decodedText: string): Promise<void> {
    if (this.empleadoService.buscando() || this.empleadoService.ordenActual()) return;

    if (navigator.vibrate) {
      navigator.vibrate(100);
    }

    // Detener la camara temporalmente para ver la orden
    await this.detenerCamara();

    this.codigoInput.set(decodedText);
    await this.empleadoService.buscarOrden(decodedText);
  }

  // Busqueda manual por codigo tipeado
  async buscarManual(): Promise<void> {
    const val = this.codigoInput().trim();
    if (!val) return;

    await this.detenerCamara();
    await this.empleadoService.buscarOrden(val);
  }

  // Validar ingreso a sala de forma independiente (RN-13)
  async validarEntrada(): Promise<void> {
    const orden = this.empleadoService.ordenActual();
    if (!orden || this.procesandoAccion()) return;

    this.procesandoAccion.set(true);
    await this.empleadoService.validarEntradaSala(orden);
    this.procesandoAccion.set(false);
  }

  // Validar entrega de confiteria de forma independiente (RN-13)
  async validarCandy(): Promise<void> {
    const orden = this.empleadoService.ordenActual();
    if (!orden || this.procesandoAccion()) return;

    this.procesandoAccion.set(true);
    await this.empleadoService.validarEntregaCandy(orden);
    this.procesandoAccion.set(false);
  }

  // Limpiar y preparar para escanear el siguiente cliente
  escanearSiguiente(): void {
    this.codigoInput.set('');
    this.empleadoService.limpiarSeleccion();
    this.iniciarCamara();
  }
}
