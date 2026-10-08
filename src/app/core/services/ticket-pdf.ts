import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';

export interface DatosTicketPdf {
  codigoManual: string;
  qrCode: string;
  peliculaTitulo: string;
  formatoIdioma?: string;
  salaNombre?: string;
  fechaHoraFuncion?: string;
  butacasTexto?: string;
  candyItemsTexto?: string;
  totalPagado: number;
  descuento?: number;
  nombreTitular?: string;
  email?: string;
  fechaCompra?: string;
  clasificacion?: string;
}

@Injectable({
  providedIn: 'root'
})
export class TicketPdfService {

  async descargarTicketPdf(datos: DatosTicketPdf): Promise<void> {
    // Formato A5 vertical (148 x 210 mm)
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a5'
    });

    const pageWidth = 148;
    const margin = 12;
    const contentWidth = pageWidth - (margin * 2);

    // 1. Cabecera superior oscura
    doc.setFillColor(18, 18, 20);
    doc.rect(0, 0, pageWidth, 28, 'F');

    // Logo CineFlow
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text('CINE', margin, 14);

    doc.setTextColor(229, 9, 20); // Rojo CineFlow
    doc.text('FLOW', margin + 17, 14);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(160, 160, 165);
    doc.text('COMPROBANTE OFICIAL DE ACCESO', margin, 20);

    // Número de ticket arriba a la derecha
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(`TICKET: ${datos.codigoManual}`, pageWidth - margin, 14, { align: 'right' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(160, 160, 165);
    const fechaEmision = datos.fechaCompra 
      ? new Date(datos.fechaCompra).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : new Date().toLocaleDateString('es-AR');
    doc.text(`Emisión: ${fechaEmision}`, pageWidth - margin, 20, { align: 'right' });

    // Barra de acento rojo
    doc.setFillColor(229, 9, 20);
    doc.rect(0, 27, pageWidth, 1.5, 'F');

    let currentY = 36;

    // 2. Información de la Película / Espectáculo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(20, 20, 20);
    doc.text(datos.peliculaTitulo.toUpperCase(), margin, currentY);
    currentY += 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(229, 9, 20);
    const formatoTxt = datos.formatoIdioma || 'FUNCIÓN GENERAL';
    doc.text(formatoTxt.toUpperCase(), margin, currentY);
    currentY += 7;

    // Caja de detalles de la función
    doc.setFillColor(245, 245, 247);
    doc.roundedRect(margin, currentY, contentWidth, 34, 3, 3, 'F');
    doc.setDrawColor(220, 220, 225);
    doc.roundedRect(margin, currentY, contentWidth, 34, 3, 3, 'S');

    const detalleY = currentY + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 105);
    doc.text('COMPLEJO', margin + 4, detalleY);
    doc.text('FECHA Y HORA', margin + 65, detalleY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(20, 20, 20);
    doc.text('CineFlow Avellaneda', margin + 4, detalleY + 5);
    
    const fechaHoraTxt = datos.fechaHoraFuncion 
      ? new Date(datos.fechaHoraFuncion).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' hs'
      : 'A confirmar en mostrador';
    doc.text(fechaHoraTxt, margin + 65, detalleY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 105);
    doc.text('SALA', margin + 4, detalleY + 14);
    doc.text('BUTACAS SELECCIONADAS', margin + 65, detalleY + 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(20, 20, 20);
    doc.text(datos.salaNombre || 'Sala Principal', margin + 4, detalleY + 19);
    doc.text(datos.butacasTexto || 'Retiro en mostrador', margin + 65, detalleY + 19);

    currentY += 40;

    // 3. Candy Bar (si tiene items incluidos)
    if (datos.candyItemsTexto) {
      doc.setFillColor(254, 249, 235);
      doc.roundedRect(margin, currentY, contentWidth, 14, 2, 2, 'F');
      doc.setDrawColor(245, 158, 11);
      doc.roundedRect(margin, currentY, contentWidth, 14, 2, 2, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(180, 83, 9);
      doc.text('CANDY BAR INCLUIDO:', margin + 4, currentY + 5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 30, 30);
      doc.text(datos.candyItemsTexto, margin + 4, currentY + 10);

      currentY += 18;
    }

    // 4. Datos del Comprador y Total
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 105);
    const titularTxt = datos.nombreTitular ? `Titular: ${datos.nombreTitular}` : '';
    const emailTxt = datos.email ? ` (${datos.email})` : '';
    doc.text(`${titularTxt}${emailTxt}`, margin, currentY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(20, 20, 20);
    doc.text(`TOTAL ABONADO: $${datos.totalPagado.toLocaleString('es-AR')}`, pageWidth - margin, currentY, { align: 'right' });

    currentY += 6;

    // Línea divisoria punteada estilo ticket
    doc.setLineDashPattern([2, 2], 0);
    doc.setDrawColor(190, 190, 195);
    doc.line(margin, currentY, pageWidth - margin, currentY);
    doc.setLineDashPattern([], 0); // restaurar continuo

    currentY += 6;

    // 5. Código QR oficial
    try {
      const qrDataUrl = await QRCode.toDataURL(datos.qrCode, {
        width: 280,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      });

      const qrSize = 46;
      const qrX = (pageWidth - qrSize) / 2;
      doc.addImage(qrDataUrl, 'PNG', qrX, currentY, qrSize, qrSize);
      currentY += qrSize + 4;
    } catch (err) {
      console.error('Error generando QR para PDF:', err);
      currentY += 10;
    }

    // Código de respaldo manual
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 20, 20);
    doc.text(`CÓDIGO MANUAL: ${datos.codigoManual}`, pageWidth / 2, currentY, { align: 'center' });
    currentY += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 115);
    doc.text('Presentá este comprobante en la entrada a la sala o mostrador de confitería.', pageWidth / 2, currentY, { align: 'center' });
    currentY += 4;

    // Leyenda de restricción etaria obligatoria (RN-07)
    if (datos.clasificacion && datos.clasificacion !== 'ATP') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(229, 9, 20);
      doc.text('El menor debe ingresar acompañado por un adulto.', pageWidth / 2, currentY, { align: 'center' });
      currentY += 4;
    }

    // Pie de página
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 165);
    doc.text('CineFlow Avellaneda — Programación IV UTN FRA • Válido para una única función', pageWidth / 2, 204, { align: 'center' });

    // Descargar archivo PDF
    const filename = `CineFlow-Ticket-${datos.codigoManual}.pdf`;
    doc.save(filename);
  }
}
