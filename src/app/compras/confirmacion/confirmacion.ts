import { Component, inject, signal, effect } from '@angular/core';
import { Router } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CompraStore } from '../../core/services/compra.store';
import { AuthService } from '../../core/services/auth';
import { TicketPdfService } from '../../core/services/ticket-pdf';
import QRCode from 'qrcode';

// Componente de Confirmacion de Orden y Emision de Comprobante.
// Muestra el resumen de la compra, genera el codigo QR interactivo (RN-13)
// y permite copiar el codigo manual o descargar el ticket oficial en formato PDF.
@Component({
  selector: 'app-confirmacion',
  imports: [DatePipe],
  templateUrl: './confirmacion.html',
  styleUrl: './confirmacion.css',
})
export class Confirmacion {
  private readonly router = inject(Router);
  readonly compraStore = inject(CompraStore);
  private readonly authService = inject(AuthService);
  readonly ticketPdfService = inject(TicketPdfService);

  // Orden confirmada recuperada de la signal o sessionStorage
  readonly orden = this.compraStore.ordenConfirmada;
  qrDataUrl = signal<string>('');
  copiado = signal<boolean>(false);
  descargandoPdf = signal<boolean>(false);

  constructor() {
    effect(async () => {
      const o = this.orden();
      if (!o) {
        this.router.navigate(['/']);
        return;
      }

      // Si hay un usuario logueado pero la orden en memoria pertenece a otro email (invitado anterior)
      const user = this.authService.usuario();
      if (user && o.email && user.email && o.email.toLowerCase() !== user.email.toLowerCase()) {
        this.compraStore.limpiarOrdenConfirmada();
        this.router.navigate(['/']);
        return;
      }

      // Generacion del QR Code vectorial a partir del token inmutable (RN-13)
      try {
        const qrUrl = await QRCode.toDataURL(o.qrCode, {
          width: 240,
          margin: 1,
          color: {
            dark: '#111111',
            light: '#ffffff',
          },
        });
        this.qrDataUrl.set(qrUrl);
      } catch (err) {
        console.error('Error generando QR Code:', err);
      }
    });
  }

  // Copia el codigo manual alfanumerico al portapapeles
  async copiarCodigo(): Promise<void> {
    const o = this.orden();
    if (!o) return;

    try {
      await navigator.clipboard.writeText(o.codigoManual);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2500);
    } catch {
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2500);
    }
  }

  // Genera y descarga el ticket oficial en formato PDF (jsPDF)
  async descargarPdf(): Promise<void> {
    const o = this.orden();
    if (!o || this.descargandoPdf()) return;

    this.descargandoPdf.set(true);
    try {
      const candyTexto = o.candyItems && o.candyItems.length > 0
        ? o.candyItems.map(c => `${c.cantidad}x ${c.producto.nombre}`).join(', ')
        : undefined;

      const butacasTexto = o.butacas && o.butacas.length > 0
        ? o.butacas.map(b => b.codigo + (b.tipo === 'VIP' ? ' (VIP)' : '')).join(', ')
        : undefined;

      await this.ticketPdfService.descargarTicketPdf({
        codigoManual: o.codigoManual,
        qrCode: o.qrCode,
        peliculaTitulo: o.pelicula?.titulo || 'Candy Bar (Solo Confiteria)',
        formatoIdioma: o.funcion ? `${o.funcion.formato} • ${o.funcion.idioma}` : 'RETIRO EN MOSTRADOR',
        salaNombre: o.funcion?.sala?.nombre || 'Mostrador Candy Bar',
        fechaHoraFuncion: o.funcion?.fecha_hora_inicio,
        butacasTexto: butacasTexto,
        candyItemsTexto: candyTexto,
        totalPagado: o.totalPagado,
        descuento: o.descuento,
        nombreTitular: o.nombreTitular,
        email: o.email,
        fechaCompra: o.fechaCompra,
        clasificacion: o.pelicula?.clasificacion
      });
    } catch (err) {
      console.error('Error al generar PDF:', err);
    } finally {
      this.descargandoPdf.set(false);
    }
  }

  // Limpia el estado de la sesion de compra y regresa a la cartelera
  volverACartelera(): void {
    this.compraStore.limpiarOrdenConfirmada();
    this.router.navigate(['/']);
  }
}
