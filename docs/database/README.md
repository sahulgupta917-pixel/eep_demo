# Database

- `warehouse_erp_schema.sql`: the PostgreSQL schema for this ERP, 102 tables. Run it on an empty
  database (`psql -d your_db -f warehouse_erp_schema.sql`). It was tested by loading the app's full
  demo data set (10,810 rows) with every foreign key checked.
- `Warehouse ERP Data Dictionary.docx`: every table and field (1,027 fields) with its type, whether
  it is required, its key, what it links to, and the label shown in the app.

Notes:
- ids are TEXT because the app makes its own ids; ERP documents have a unique `name`
  (the document number), and links between documents use it.
- `users.password_hash` should hold a bcrypt / argon2 hash, never the plain password.
- Empty values are stored as NULL, not as empty text.
