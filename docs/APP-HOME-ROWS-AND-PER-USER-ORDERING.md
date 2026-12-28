# KULSHI YAMAK — Official Home Organization Update

**Status:** Approved product specification; implementation and deployment are still pending.  
**Application identity:** Keep the official name **كلشي يمك**, existing logo, colors, branding, and product purpose.  
**Release constraint:** Keep the existing public app URL and download URL unchanged.

## 1. Main entry and specialty selection

The first screen remains the single official entry point:
- Create account
- Sign in
- Choose the account specialty

Specialties include:
- Consumer
- Trader
- Shop or office
- Taxi and transport
- Doctor / healthcare
- Pharmacy
- Teacher
- Sports field or rental hall owner

The selected specialty controls relevant tools and dashboards. It must not hide public categories that the user is permitted to browse.

## 2. Home screen: vertical phone-style rows

Render the home page as a vertically scrolling list of category rows, similar to the rows in a phone settings/catalog screen. Do not replace this with one large grid of category tiles.

Each row contains:
- A clear category title and icon
- A compact horizontal, touch-scrollable strip of its subcategories
- A consistent row height and spacing
- No duplicated category rows or navigation bars

The page must adapt to phones, tablets, and desktop screens without horizontal page overflow. Horizontal scrolling is confined to each row.

## 3. Category hierarchy and examples

Use a consistent hierarchy for every product/service domain:

**Main category → subcategory → listing/service → details**

Examples:
- Phones and electronics → phones, cases, accessories, screens, spare parts, chargers, audio devices
- Clothing and fashion → men's, women's, children's clothing, shoes, bags, watches, accessories
- Vehicles → cars, motorcycles, spare parts, tires, oils, accessories, maintenance
- Construction and electrical → building materials, electrical supplies, plumbing, paints, tools
- Healthcare → pharmacies, doctors, doctor directory, clinics, laboratories
- Education → primary, intermediate, preparatory, institutes, universities/colleges, tutors
- Taxi and transport → regular taxi, VIP, family vehicles, delivery, trucks, haulage, excavators, loaders
- Sports and rentals → football fields, sports halls, event halls, meeting rooms, hourly bookings
- Preserve the other official app categories, including food, real estate, solar energy, offices/services, beauty, games/top-ups, advertising/posts, and KULSHI MESH.

The category catalog must be extensible. Do not hard-code the examples as the complete catalog or remove existing categories.

## 4. Listings and services

Opening a subcategory shows only relevant listings and services. Preserve existing listing records and their ownership. Product cards retain their existing supported fields (images, title, price, quantity/availability, seller, details, and actions). Booking/service categories retain their own booking flows and provider details.

## 5. Personal drag-and-drop ordering

Allow each signed-in user to customize their own home layout:
- Long-press a category row to enter drag mode.
- Drag rows vertically and drop them into the preferred order.
- Allow subcategory items within a row to be reordered horizontally where supported.
- Save the user's ordering preference to that user's own settings.
- Restore the default order on request.
- A user's custom order must never change another user's layout or the administrator's global default.
- Provide accessible alternatives for keyboard and assistive-technology users; do not rely on long-press alone.

For guests, show the official default order. For new users, initialize from the current administrator-approved default.

## 6. Data, security, and backward compatibility

This is a presentation and preference update, not a data migration:
- Do not delete, reset, rename, or overwrite user accounts, products, posts, bookings, messages, wallet records, or Firebase data.
- Do not change the official app name, logo, identity, or existing public URL.
- Keep user layout preferences separate from business content and listing records.
- Before choosing a Firestore document path, inspect the current data-contract inventory and existing profile/settings implementation. Reuse the established per-user settings location if one exists.
- Firestore rules must permit a user to read/write only their own layout preference, while preserving all existing ownership checks. Never weaken existing security rules to make the feature work.
- Do not publish modified Firestore rules or run a Firebase deployment until rules are reviewed and tested in the emulator against existing account, listing, booking, and admin access.
- No production data writes are part of this specification.

## 7. Reliability, testing, and release

Before release:
1. Audit the current home rendering and category data sources; reuse them rather than creating duplicate category systems.
2. Verify scripts and navigation are loaded once only.
3. Test login, logout, specialty selection, and direct navigation.
4. Test long-press drag/drop, persistence after refresh/re-login, per-user isolation, and restore-default.
5. Test empty categories, long Arabic labels, RTL layout, touch scrolling, keyboard access, and responsive phone/tablet/desktop layouts.
6. Check browser console and ensure the app does not freeze after sign-in.
7. Run the existing project tests and add tests for category ordering and preference isolation.
8. Verify GitHub Pages deployment and the fixed app URL before announcing publication.

## 8. Release scope

This document records the approved internal update requirements only. It does **not** claim that the UI, drag-and-drop behavior, Firestore rules, APK, or GitHub Pages deployment have been implemented or released. Keep work on the existing development branch until reviewed; do not merge to the production branch or alter the live app merely by recording this specification.
