-- Rollback for 20261223150000_documents_topology.

drop policy if exists diagram_edges_update_tenant on diagram_edges;
drop policy if exists diagram_edges_insert_tenant on diagram_edges;
drop policy if exists diagram_edges_select_tenant on diagram_edges;
drop policy if exists diagram_nodes_update_tenant on diagram_nodes;
drop policy if exists diagram_nodes_insert_tenant on diagram_nodes;
drop policy if exists diagram_nodes_select_tenant on diagram_nodes;
drop policy if exists diagrams_update_tenant on diagrams;
drop policy if exists diagrams_insert_tenant on diagrams;
drop policy if exists diagrams_select_tenant on diagrams;
drop policy if exists document_links_insert_tenant on document_links;
drop policy if exists document_links_select_tenant on document_links;
drop policy if exists documents_update_tenant on documents;
drop policy if exists documents_insert_tenant on documents;
drop policy if exists documents_select_tenant on documents;

drop trigger if exists documents_provenance_guard on documents;

drop table if exists diagram_edges;
drop table if exists diagram_nodes;
drop table if exists diagrams;
drop table if exists document_links;
drop table if exists documents;
