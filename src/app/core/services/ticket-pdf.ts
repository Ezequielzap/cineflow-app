import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';

/**
 * Parametros requeridos para la composicion y renderizado del ticket oficial en PDF.
 */
export interface DatosTicketPdf {
  /** Codigo alfanumerico manual para contingencia en terminales */
  codigoManual: string;
  /** Cadena que codifica el contenido del codigo QR oficial */
  qrCode: string;
  /** Titulo de la pelicula proyectada */
  peliculaTitulo: string;
  /** Formato e idioma de la funcion (ej. 3D • Castellano) */
  formatoIdioma?: string;
  /** Nombre de la sala fisica */
  salaNombre?: string;
  /** Horario y fecha de la funcion */
  fechaHoraFuncion?: string;
  /** Asientos reservados (ej. Fila D: 12, 13) */
  butacasTexto?: string;
  /** Detalle consolidado de productos de Candy Bar */
  candyItemsTexto?: string;
  /** Monto final neto abonado en ARS */
  totalPagado: number;
  /** Importe bonificado por cupones comerciales */
  descuento?: number;
  /** Nombre del titular de la compra */
  nombreTitular?: string;
  /** Correo electronico del titular */
  email?: string;
  /** Fecha y hora de emision de la orden */
  fechaCompra?: string;
  /** Clasificacion de edad (ATP, +13, +18) para impresion de advertencia legal (RN-07) */
  clasificacion?: string;
}

/**
 * Servicio encargado de la generacion y descarga del comprobante oficial de acceso en formato PDF.
 * Genera un documento A5 vertical con codigo QR vectorial incrustado, desglose financiero
 * y la leyenda obligatoria de RN-07 ("El menor debe ingresar acompanado por un adulto").
 */
@Injectable({
  providedIn: 'root'
})
export class TicketPdfService {

  /**
   * Genera el documento PDF en memoria y dispara su descarga directa en el navegador.
   * @param datos Informacion consolidada de la orden de compra confirmada.
   */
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

    // Numero de ticket arriba a la derecha
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(`#${datos.codigoManual}`, pageWidth - margin, 14, { align: 'right' });

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(160, 160, 165);
    const fechaEmision = datos.fechaCompra || new Date().toLocaleDateString('es-AR');
    doc.text(`Emitido: ${fechaEmision}`, pageWidth - margin, 20, { align: 'right' });

    let currentY = 36;

    // 2. Informacion de la Pelicula y Sala (si incluye entradas)
    if (datos.peliculaTitulo && datos.peliculaTitulo !== 'Compra de Confiteria') {
      doc.setFillColor(245, 245, 248);
      doc.roundedRect(margin, currentY, contentWidth, 38, 3, 3, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20, 20, 20);
      doc.text(datos.peliculaTitulo.toUpperCase(), margin + 4, currentY + 8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 85);
      const subInfo = [datos.formatoIdioma, datos.clasificacion ? `Clasif: ${datos.clasificacion}` : '']
        .filter(Boolean)
        .join(' • ');
      doc.text(subInfo, margin + 4, currentY + 14);

      // Sala y Horario
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(20, 20, 20);
      doc.text(datos.salaNombre || 'Sala Principal', margin + 4, currentY + 22);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 100, 105);
      doc.text(datos.fechaHoraFuncion || '', margin + 4, currentY + 27);

      // Butacas destacadas
      if (datos.butacasTexto) {
        doc.setFillColor(229, 9, 20);
        doc.roundedRect(pageWidth - margin - 52, currentY + 16, 48, 14, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(255, 255, 255);
        doc.text('BUTACAS:', pageWidth - margin - 28, currentY + 21, { align: 'center' });
        doc.setFontSize(7.5);
        doc.text(datos.butacasTexto, pageWidth - margin - 28, currentY + 26, { align: 'center' });
      }

      currentY += 44;
    }

    // 3. Candy Bar (si incluye confiteria)
    if (datos.candyItemsTexto) {
      doc.setFillColor(248, 248, 250);
      doc.roundedRect(margin, currentY, contentWidth, 22, 2, 2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(20, 20, 20);
      doc.text('CONFITERIA Y CANDY BAR', margin + 4, currentY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(80, 80, 85);
      doc.text(datos.candyItemsTexto, margin + 4, currentY + 12);

      currentY += 28;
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

    // Linea divisoria punteada estilo ticket
    doc.setLineDashPattern([2, 2], 0);
    doc.setDrawColor(190, 190, 195);
    doc.line(margin, currentY, pageWidth - margin, currentY);
    doc.setLineDashPattern([], 0);

    currentY += 6;

    // 5. Codigo QR oficial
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

    // Codigo de respaldo manual
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 20, 20);
    doc.text(`CODIGO MANUAL: ${datos.codigoManual}`, pageWidth / 2, currentY, { align: 'center' });
    currentY += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 115);
    doc.text('Presenta este comprobante en la entrada a la sala o mostrador de confiteria.', pageWidth / 2, currentY, { align: 'center' });
    currentY += 4;

    // Leyenda de restriccion etaria obligatoria (RN-07)
    if (datos.clasificacion && datos.clasificacion !== 'ATP') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(229, 9, 20);
      doc.text('El menor debe ingresar acompanado por un adulto.', pageWidth / 2, currentY, { align: 'center' });
      currentY += 4;
    }

    // Pie de pagina
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 165);
    doc.text('CineFlow Avellaneda — Programacion IV UTN FRA • Valido para una unica funcion', pageWidth / 2, 204, { align: 'center' });

    // Descargar archivo PDF
    const filename = `CineFlow-Ticket-${datos.codigoManual}.pdf`;
    doc.save(filename);
  }
}
