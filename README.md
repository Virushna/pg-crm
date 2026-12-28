# StayOS — Modern PG & Co-Living Management CRM

A sleek, zero-dependency Paying Guest (PG) & Co-Living Management CRM built with Node.js (`server.mjs`) and a modern glassmorphic web interface (`public/`).

## Highlights

- **Pre-aligned 30 Rooms & 60 Residents**:
  - **30 Rooms** across 3 floors (`101–110`, `201–210`, `301–310`) configured with **3-sharing** and **4-sharing** capacities (`104` total beds).
  - **60 Active Residents** distributed across rooms (`8` completely free rooms, `10` rooms with 2 residents, `8` rooms with 3 residents, `4` rooms with 4 residents), plus 1-click **Shuffle Demo** re-allocation.
- **Sleek Glassmorphic Command Center**:
  - Dark-obsidian frosted glass UI with instant **Dark / Light Theme** toggle.
  - **Animated SVG Radial Telemetry** for Monthly Rent Collection % (`₹ Collected` vs `₹ Due`) and Bed Occupancy %.
  - **Interactive 30-Room Building Matrix** (`Floor 03` → `Floor 01`) with live bed status pips and a **Slide-Over Room Inspector Drawer**.
  - **Quick-Jump Command Search (`/`)** to jump straight to any resident or room.
- **WhatsApp Fee Reminder Studio**:
  - **Instant Deep-Link Mode (Zero Setup)**: 1-click personalized `wa.me` reminders or a **Guided Bulk Queue** for all unpaid residents, complete with a **Live Smartphone Preview** and clickable variable chips (`{name}`, `{room}`, `{amount}`, `{upiId}`, `{month}`).
  - **Meta WhatsApp Business Cloud API Mode**: Optional direct server-side bulk WhatsApp dispatch.
- **Easy Real-PG Onboarding**:
  - Customize property name, address, UPI handle, room capacities, export/import JSON backups, export CSV rent ledgers, or clear sample residents while keeping your 30 rooms intact.

## Quick Start

```bash
npm start
```

Open **http://localhost:3456** in your browser.
