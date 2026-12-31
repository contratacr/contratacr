-- Which place each reference of a source is (dir_import_ref_place), for the moves between sections.
create index datos_dir_field_provenance_negocios_ref on datos_dir_field_provenance_negocios(source_id,source_ref) where field='name';
