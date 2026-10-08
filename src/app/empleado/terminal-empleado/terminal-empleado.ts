import { Component, OnInit, OnDestroy, inject, signal, Input } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EmpleadoService, OrdenValidacionUI } from '../../core/services/empleado.service';
import { AuthService } from '../../core/services/auth';
import { Html5Qrcode } from 'html5-qrcode';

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
    // Iniciar la cámara automáticamente si el navegador lo permite
    this.iniciarCamara();
  }

  ngOnDestroy(): void {
    this.detenerCamara();
  }

  // RF-23: Iniciar escáner con la cámara del dispositivo
  async iniciarCamara(): Promise<void> {
    this.errorCamara.set(null);
    try {
      if (!this.html5QrCode) {
        this.html5QrCode = new Html5Qrcode(this.elementId);
      }

      await this.html5QrCode.start(
        { facingMode: 'environment' }, // Preferir cámara trasera en celulares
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
      console.warn('No se pudo acceder a la cámara:', err);
      this.camaraActiva.set(false);
      this.errorCamara.set('No se pudo acceder a la cámara. Podés ingresar el código alfanumérico manualmente.');
    }
  }

  // Detener la cámara
  async detenerCamara(): Promise<void> {
    if (this.html5QrCode && this.html5QrCode.isScanning) {
      try {
        await this.html5QrCode.stop();
        this.camaraActiva.set(false);
      } catch (e) {
        console.warn('Error al detener cámara:', e);
      }
    }
  }

  // Callback cuando la cámara detecta un QR
  async onQrDetectado(decodedText: string): Promise<void> {
    // Si ya estamos procesando una orden, no reescanear de inmediato
    if (this.empleadoService.buscando() || this.empleadoService.ordenActual()) return;

    if (navigator.vibrate) {
      navigator.vibrate(100);
    }

    // Detener la cámara temporalmente para ver la orden
    await this.detenerCamara();

    this.codigoInput.set(decodedText);
    await this.empleadoService.buscarOrden(decodedText);
  }

  // RF-23: Búsqueda manual por código tipeado
  async buscarManual(): Promise<void> {
    const val = this.codigoInput().trim();
    if (!val) return;

    await this.detenerCamara();
    await this.empleadoService.buscarOrden(val);
  }

  // RF-24: Validar ingreso a sala
  async validarEntrada(): Promise<void> {
    const orden = this.empleadoService.ordenActual();
    if (!orden || this.procesandoAccion()) return;

    this.procesandoAccion.set(true);
    await this.empleadoService.validarEntradaSala(orden);
    this.procesandoAccion.set(false);
  }

  // RF-24: Validar entrega de candy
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
