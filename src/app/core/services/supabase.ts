//Servicio Singleton central para la instancia de SupabaseClient, queries de tablas y canales WebSockets (Realtime).

import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

/**
 * Servicio Singleton de infraestructura para la conexion con la plataforma Supabase.
 * Inicializa y expone la instancia de cliente de Supabase (`SupabaseClient`) utilizando
 * las credenciales publicas configuradas en los environments del proyecto.
 */
@Injectable({
  providedIn: 'root',
})
export class SupabaseService {

  //Instancia privada que mantiene la conexion activa con Supabase
  private clientInstance: SupabaseClient;

  /*
   Inicializa la conexion con Supabase utilizando `supabaseUrl` y `supabaseAnonKey`.
   Se ejecuta una unica vez al instanciarse el servicio.
  */
  constructor() {
    this.clientInstance = createClient(
      environment.supabaseUrl,
      environment.supabaseAnonKey
    );
  }

  /**
   Proporciona acceso directo a la instancia completa del cliente de Supabase.
   @returns La instancia de `SupabaseClient`.
   */
  get cliente(): SupabaseClient {
    return this.clientInstance;
  }

  //Acceso al modulo de autenticacion de Supabase (registro, inicio de sesion, OAuth, JWT)
  get auth() {
    return this.clientInstance.auth;
  }

  /**
   * Genera un constructor de consultas (Query Builder) para una tabla especifica de PostgreSQL.
   * @param table Nombre de la tabla de la base de datos (ej. 'peliculas', 'funciones', 'ordenes_compra').
   * @returns Constructor de consulta de Supabase para realizar SELECT, INSERT, UPDATE o DELETE.
   */
  from(table: string) {
    return this.clientInstance.from(table);
  }

  /**
   * Crea o suscribe a un canal de comunicacion bidireccional en tiempo real (WebSockets / Realtime).
   * Utilizado para sincronizacion de butacas en vivo entre multiples clientes concurrentes.
   * @param name Nombre identificador del canal en tiempo real.
   */
  channel(name: string) {
    return this.clientInstance.channel(name);
  }

  /**
   * Desconecta y elimina un canal en tiempo real previamente abierto.
   * @param channel Canal a remover para liberar recursos de red.
   */
  removeChannel(channel: any) {
    return this.clientInstance.removeChannel(channel);
  }
}
