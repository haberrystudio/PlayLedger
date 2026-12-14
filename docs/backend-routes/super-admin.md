# Super Admin API Routes

## Base Path: `/v1/super-admin`

### 1. Login
- **Endpoint**: `POST /v1/super-admin/login`
- **Request Body**:
  ```json
  {
    "email": "haberrydigital@gmail.com",
    "password": "YOUR_PASSWORD"
  }
  ```
- **Response**: `200 OK`
  ```json
  {
    "token": "64_char_hex_token",
    "maxAge": 28800
  }
  ```

### 2. Overview & Analytics
- **Endpoint**: `GET /v1/super-admin/overview`
- **Headers**:
  `Authorization: Bearer <token>`
- **Response**: `200 OK`
  ```json
  {
    "email": "haberrydigital@gmail.com",
    "expiresAt": "2026-11-22T19:33:02.115Z",
    "adminCount": 1,
    "metrics": {
      "balance": { "title": "Platform Revenue", "amount": "₹28,52,450.00", "change": "+1.5%" },
      "savings": { "title": "Live Venues & Shifts", "amount": "3 Open Shifts", "change": "+2 players" },
      "investments": { "title": "Counter Devices Health", "amount": "100% Online", "change": "All synced" }
    },
    "wallets": [
      { "id": "inr-primary", "currency": "INR", "amount": "₹24,67,800.00", "limit": "Limit is ₹10L a month", "status": "Active" }
    ],
    "cashFlow": {
      "total": "₹54,03,234.45",
      "period": "Yearly",
      "currency": "INR",
      "chartData": [...]
    },
    "recentActivities": [...]
  }
  ```

### 3. Logout
- **Endpoint**: `POST /v1/super-admin/logout`
- **Headers**:
  `Authorization: Bearer <token>`
- **Response**: `204 No Content`
