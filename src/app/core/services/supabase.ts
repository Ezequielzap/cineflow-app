import { Injectable } from "@angular/core";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

//Trae la URL y la Clave secreta que guardaste antes en environment.ts
import { environment } from "../../../environments/environment";

//Le dice a Angular que este servicio es único y global (Singleton).
@Injectable({
    providedIn: 'root',
})
export class SupabaseService {
    //varienble privada que guarda la conexion activa con supabase
    private clientInstance: SupabaseClient;


    constructor() {
        //al arrancar la app , abre la conexion usando tu URL y anonKey
        //Se ejecuta una sola vez en el constructor para encender la conexión con tu base de datos de Supabase.
        this.clientInstance = createClient(
            environment.supabaseUrl,
            environment.supabaseAnonKey
        );
    }
    //1.atajo para obtener el clente completo si hiciera falta
    get cliente(): SupabaseClient {
        return this.clientInstance;
    }

    //2.atajo para manejar login , registro y sesiones
    get auth() {
        return this.clientInstance.auth;
    }

    //3.atajo para consultar cualquier tabla (peliculas , salas, etc)
    from(table: string) {
        return this.clientInstance.from(table);
    }

    //4. atajo para canales y suscripciones en tiempo real
    channel(name: string) {
        return this.clientInstance.channel(name);
    }

    removeChannel(channel: any) {
        return this.clientInstance.removeChannel(channel);
    }
}





























