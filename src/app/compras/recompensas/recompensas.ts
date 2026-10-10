import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth';
import { RecompensaService } from '../../core/services/recompensa';
import { Recompensa, CanjeRecompensa } from '../../core/models/recompensa.model';
import QRCode from 'qrcode';

// Componente del Centro de Recompensas y Fidelizacion (RN-10).
// Permite a los clientes registrados explorar el catalogo de premios,
// consultar los puntos requeridos, canjear beneficios emitiendo un voucher con QR
// y revisar su historial de canjes anteriores.
@Component({
  selector: 'app-recompensas',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './recompensas.html',
  styleUrl: './recompensas.css'
})
export class Recompensas implements OnInit {
  readonly authService = inject(AuthService);
  readonly recompensaService = inject(RecompensaService);

  // Pestana activa: catalogo de premios o historial de canjes
  readonly tabActivo = signal<'PREMIOS' | 'HISTORIAL'>('PREMIOS');

  // Modal de confirmacion de canje
  readonly recompensaAConfirmar = signal<Recompensa | null>(null);
  readonly procesandoCanje = signal<boolean>(false);

  // Modal del voucher generado exitosamente tras el canje
  readonly voucherGenerado = signal<{
    recompensa: Recompensa;
    codigoVoucher: string;
    qrDataUrl: string;
    fecha: string;
  } | null>(null);

  // Modal para inspeccionar el QR de un canje previo en el historial
  readonly qrHistorialSeleccionado = signal<{
    tipo: string;
    fecha: string;
    puntos: number;
    qrDataUrl: string;
    entregado: boolean;
    fechaEntrega?: string | null;
    codigo: string;
  } | null>(null);

  readonly mensajeExito = signal<string | null>(null);
  readonly mensajeError = signal<string | null>(null);

  ngOnInit(): void {
    this.recompensaService.cargarRecompensas();

    const u = this.authService.usuario();
    if (u) {
      this.recompensaService.cargarMisCanjes(u.id);
      this.authService.refrescarPuntos();
    }
  }

  // Alterna entre la pestana de premios y la de historial
  setTab(tab: 'PREMIOS' | 'HISTORIAL'): void {
    this.tabActivo.set(tab);
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
  }

  // Devuelve los puntos requeridos para el beneficio
  obtenerCostoPuntos(rec: Recompensa): number {
    return rec.puntos_requeridos || rec.costo_puntos || 0;
  }

  // Calcula cuantos puntos le faltan al usuario para alcanzar la recompensa
  puntosFaltantes(rec: Recompensa): number {
    return Math.max(0, this.obtenerCostoPuntos(rec) - this.authService.puntosFidelidad());
  }

  // Calcula el saldo proyectado de puntos si realiza el canje
  nuevoSaldoRestante(rec: Recompensa): number {
    return Math.max(0, this.authService.puntosFidelidad() - this.obtenerCostoPuntos(rec));
  }

  // Comprueba si el usuario tiene saldo suficiente para canjear
  puedeCanjear(rec: Recompensa): boolean {
    return this.authService.puntosFidelidad() >= this.obtenerCostoPuntos(rec);
  }

  // Abre el modal de confirmacion previa al canje
  abrirConfirmacion(rec: Recompensa): void {
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
    this.recompensaAConfirmar.set(rec);
  }

  // Cierra el modal de confirmacion
  cerrarConfirmacion(): void {
    this.recompensaAConfirmar.set(null);
  }

  // Ejecuta el debito de puntos y emision del voucher de recompensa (RN-10)
  async confirmarCanje(): Promise<void> {
    const rec = this.recompensaAConfirmar();
    if (!rec || this.procesandoCanje()) return;

    this.procesandoCanje.set(true);
    this.mensajeError.set(null);

    const resultado = await this.recompensaService.canjearRecompensa(rec);

    this.procesandoCanje.set(false);
    this.recompensaAConfirmar.set(null);

    if (resultado.exito && resultado.voucher) {
      this.mensajeExito.set(resultado.mensaje);
      try {
        const qrDataUrl = await QRCode.toDataURL(resultado.voucher, {
          width: 320,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        });

        this.voucherGenerado.set({
          recompensa: rec,
          codigoVoucher: resultado.voucher,
          qrDataUrl,
          fecha: new Date().toISOString()
        });
      } catch (err) {
        console.error('Error generando QR de voucher:', err);
      }
    } else {
      this.mensajeError.set(resultado.mensaje);
    }
  }

  // Cierra el modal de voucher obtenido
  cerrarModalVoucher(): void {
    this.voucherGenerado.set(null);
  }

  // Muestra el QR de un canje historico para presentar en boleteria o candy
  async verQrHistorial(canje: CanjeRecompensa): Promise<void> {
    const token = `CANJE-${canje.id.substring(0, 8).toUpperCase()}`;
    try {
      const qrDataUrl = await QRCode.toDataURL(token, {
        width: 320,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      });
      this.qrHistorialSeleccionado.set({
        tipo: canje.tipo_recompensa,
        fecha: canje.created_at,
        puntos: canje.puntos_gastados,
        qrDataUrl,
        entregado: Boolean(canje.entregado),
        fechaEntrega: canje.fecha_entrega,
        codigo: token
      });
    } catch (err) {
      console.error(err);
    }
  }

  // Cierra el modal de visualizacion de QR historico
  cerrarModalHistorial(): void {
    this.qrHistorialSeleccionado.set(null);
  }
}
