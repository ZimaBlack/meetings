# Google Calendar y correos · pasos

Unos 20 minutos. Todo queda en la cuenta de Google de Zima Black y en tu Supabase; no hay que pagar nada.

**Qué correos salen** (el detalle, con los textos, está en `SIMULACION.md`):
- Reunión reservada: confirmación con Meet al visitante + aviso a Zima Black. Cancelada: Google le avisa al visitante + aviso a Zima Black.
- Consulta del formulario de la landing: confirmación al cliente + aviso a Zima Black.
- Alta desde la página de gracias: bienvenida con el plazo de la puesta en marcha según cómo eligió pagar, pedido de material según el plan, aviso a Zima Black.
- Un día antes de que venza el plazo sin pagar: recordatorio + aviso a Zima Black.
- En el portal, «Marcar pagada» y «Activar»: pago recibido y página lista con las funciones (premium sí o no) + aviso a Zima Black.

**Instalalo en la cuenta de Zima Black** (zma.blk.design@gmail.com): los correos salen desde ahí y las respuestas de los clientes vuelven ahí. Las reuniones se agendan en el calendario de esa cuenta.

## 1. Supabase
1. **SQL Editor → New query**, pegá todo `supabase/calendario.sql` y tocá **Run**.
2. En los resultados aparece **secreto para el script**: copialo (lo usás en el paso 2).
3. **New query** otra vez, pegá todo `supabase/clientes.sql` y tocá **Run**.

## 2. El script de Google
1. Con la cuenta de Zima Black, entrá a **script.google.com → Nuevo proyecto** y llamalo `Reuniones ZMA BLK`.
2. Borrá lo que haya en `Código.gs` y pegá todo `google-apps-script/Codigo.gs`.
3. En `CONFIG.SECRETO`, reemplazá `PEGAR-ACA-EL-SECRETO` por el secreto. **Guardar**.
4. A la izquierda, **Servicios (+) → Google Calendar API → Agregar** (dejá el nombre `Calendar`).
5. Arriba elegí la función **configurar** y tocá **Ejecutar**. Google pide permisos:
   **Revisar permisos → tu cuenta**. Si dice "Google no verificó esta app", es porque el script es tuyo:
   **Configuración avanzada → Ir a Reuniones ZMA BLK → Permitir**.
   Al terminar, el registro dice "Listo: horarios cada 15 minutos y recordatorios de pago cada hora".
6. **Implementar → Nueva implementación →** engranaje **→ Aplicación web**.
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
   
   **Implementar** y copiá la **URL de la aplicación web** (termina en `/exec`).

## 3. Unir las dos cosas
En Supabase, **SQL Editor**, pegá esto con tu URL y tocá **Run**:

```sql
update reunion.integracion set script_url = 'PEGAR-LA-URL-QUE-TERMINA-EN-/exec';
```

## 4. Probar (con un correo tuyo, no el de Zima Black)
1. Reservá un horario en https://zimablack.github.io/meetings/: tiene que aparecer el evento con Meet, llegarte la confirmación y a Zima Black el aviso. Cancelala en el portal.
2. Mandá una consulta desde el formulario de la landing de turnos: te llega la confirmación y a Zima Black el aviso.
3. Completá el alta en la página de gracias (`/portfolio/turnos/gracias/`) sin pagar nada: te llegan la bienvenida y el pedido de material.
4. En el portal, en **Clientes de Turnos**, tocá «Marcar pagada» y después «Activar» con un link cualquiera: te llega cada correo.
5. Cancelá el alta de prueba en el portal.

## Ajustes
- Plazos de la puesta en marcha, días de armado y límite por hora: en Supabase, **Table Editor → reunion → clientes_ajustes**.
- Copia a tu correo personal: `CONFIG.COPIA_PERSONAL` en el script.
- Datos para transferir (alias o CBU): `CONFIG.DATOS_TRANSFERENCIA`. Si queda vacío, al que elige transferencia se le pide que responda el correo.

## Bueno saber
- Gmail deja mandar unos 100 correos por día desde un script: sobra para reuniones.
- El visitante de una reunión recibe dos correos: la invitación de Google Calendar y la confirmación con tu firma.
- Si Supabase manda dos veces el mismo aviso, el script no repite el correo.
- Si cambiás el código, siempre hay que hacer el paso "Nueva versión"; si no, sigue corriendo la anterior.
- Para desconectar todo: `update reunion.integracion set script_url = null;` y borrar el activador del script (ícono del reloj).
