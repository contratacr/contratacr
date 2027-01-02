-- Stage 5 of the reviews of professionals (src/lib/datos/resenas_pro, docs/infra/puerta-de-datos.md): the area can be moved. The two triggers of 0114 go, and it has its row. The order of 0116 stays:
-- solicitudes, seguimientos and moderacion go before it and come back after it.
drop trigger datos_areas_resenas_pro_nueva;
drop trigger datos_areas_resenas_pro_ida;
insert into datos_areas(area) values('resenas_pro');
