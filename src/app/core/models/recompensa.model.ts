export interface Recompensa {
  id: string;
  nombre: string;
  descripcion?: string;
  puntos_requeridos: number;
  costo_puntos?: number;
  imagen_url?: string;
  categoria?: string;
  activo?: boolean;
}

export interface CanjeRecompensa {
  id: string;
  usuario_id: string;
  tipo_recompensa: string;
  puntos_gastados: number;
  codigo_voucher?: string;
  created_at: string;
  entregado?: boolean;
  fecha_entrega?: string | null;
}
