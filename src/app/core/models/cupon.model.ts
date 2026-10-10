//Modela los cupones de descuento comercial aplicables en el checkout.

export interface Cupon {
  id: string;
  codigo: string;
  porcentaje_descuento: number;
  tipo: 'PRIMERA_COMPRA' | 'MAYOR_50' | 'GENERAL';
  activo: boolean;
  created_at?: string;
}
