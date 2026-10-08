import { FormatoPelicula, IdiomaPelicula } from './pelicula.model';
export interface Funcion {
  id: string;
  pelicula_id: string;
  sala_id: string;
  fecha_hora_inicio: string;
  fecha_hora_fin: string;
  formato: FormatoPelicula;
  idioma: IdiomaPelicula;
  precio_base: number;
  activa: boolean;
  created_at?: string;
  sala?: {
    id: string;
    nombre: string;
    capacidad_total?: number;
  };
}
