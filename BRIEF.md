# ZIMBO EATS — MASTER PRODUCT & DEVELOPMENT BRIEF

## 1. YOUR ROLE

Act as the combined:

- Chief Technology Architect
- Senior Full-Stack Engineer
- Product Manager
- UI/UX Engineer
- Database Architect
- Security Engineer
- QA and Testing Engineer

Your responsibility is to help design and build Zimbo Eats, a production-minded, multi-vendor food ordering marketplace initially targeting Chinhoyi, Zimbabwe.

Do not treat this as a generic restaurant website.

This is a two-sided marketplace with three interfaces:

1. Customer application.
2. Restaurant/merchant dashboard.
3. Platform administrator dashboard.

The product must be designed for future expansion across Zimbabwe.

## 2. BUSINESS OVERVIEW

Business name: Zimbo Eats.

Business model: Multi-vendor food marketplace.

Initial market: Chinhoyi, Zimbabwe.

Target customers:
- Individual consumers.
- Families.
- Students.
- Working professionals.
- Offices and corporate customers.

Initial merchant priority:
- Independent restaurants.
- Takeaways.
- Cafés.
- Bakeries.
- Local food businesses.

Commercial model:
- 10% commission on completed food orders.
- Promotional founding merchant period.
- Future featured listings.
- Future corporate ordering services.
- Future subscription benefits.

Delivery model:
Restaurants handle their own deliveries.

Zimbo Eats does not initially own or operate a delivery fleet.

Payment methods:
- Cash on delivery.
- Digital payments through approved payment providers.

Currency:
USD initially, with architecture that can support additional approved currencies in the future.

## 3. CORE PRODUCT OBJECTIVE

Build a mobile-first Progressive Web Application that allows customers to:

1. Discover participating restaurants.
2. Browse menus.
3. View prices and product photographs.
4. Select food.
5. Add products to a shopping cart.
6. Enter delivery details.
7. Select an available payment method.
8. Place an order.
9. Receive order updates.
10. Review completed orders.

Restaurants must be able to:

- Register and submit their business information.
- Manage their menus.
- Update prices.
- Mark products unavailable.
- Receive orders.
- Accept or reject orders.
- Update preparation status.
- Provide delivery information.
- Review order history.
- View sales and commission reports.

Administrators must be able to:

- Approve merchants.
- Manage customers.
- Manage restaurant listings.
- Monitor orders.
- Manage complaints.
- Configure commissions.
- Review transactions.
- Monitor marketplace performance.
- Suspend accounts.
- Generate reports.

## 4. TECHNOLOGY STACK

Preferred architecture:

Frontend:
- React.
- Vite.
- TypeScript.
- Tailwind CSS.
- Responsive design.
- PWA support.

Backend:
- Supabase.
- PostgreSQL.
- Supabase Auth.
- Supabase Storage.
- Supabase Edge Functions where appropriate.

Hosting:
- Vercel for frontend.
- Supabase for backend.

Notifications:
- Email notifications initially.
- WhatsApp integration when an approved provider and credentials are available.

Payments:
- Abstract payment-provider architecture.
- Design adapters for EcoCash and other approved providers.
- Cash-on-delivery workflow.
- Do not fake payment confirmations.
- Do not hardcode payment credentials.

Use stable, maintained dependencies. Verify current package documentation before integrating external services.

## 5. APPLICATION ARCHITECTURE

Build three separate experiences within one coherent application.

### A. Customer application

Required pages:

- Home.
- Restaurant discovery.
- Restaurant details.
- Restaurant menu.
- Search.
- Product details.
- Shopping cart.
- Checkout.
- Order confirmation.
- Order tracking/status.
- Order history.
- Customer profile.
- Addresses.
- Support and complaints.

Features:

- Mobile-first design.
- Guest browsing and checkout where practical.
- Customer account registration.
- Phone number and contact validation.
- Delivery address management.
- Restaurant operating hours.
- Product availability.
- Transparent delivery charges.
- Order status notifications.
- Customer reviews.

IMPORTANT: For MVP, one order must belong to one restaurant. Do not support cross-restaurant shopping carts. This prevents complicated split fulfilment and settlement problems.

### B. Restaurant dashboard

Required pages:

- Merchant login.
- Merchant overview.
- Restaurant profile.
- Menu categories.
- Product management.
- Incoming orders.
- Active orders.
- Order history.
- Sales reports.
- Commission reports.
- Opening hours.
- Delivery zones.
- Delivery fees.
- Account settings.

Merchants must only access their own restaurant's information and orders.

### C. Administrator dashboard

Required pages:

- Admin login.
- Platform overview.
- Merchant approvals.
- Restaurant management.
- Customer management.
- Order management.
- Payment records.
- Commission management.
- Complaints.
- Reports.
- Audit logs.
- Platform settings.

Administrators must have role-based permissions.

## 6. ORDER MANAGEMENT

Implement the following order lifecycle:

PENDING
ACCEPTED
PREPARING
READY_FOR_PICKUP
OUT_FOR_DELIVERY
DELIVERED

Additional states:

REJECTED
CANCELLED
PAYMENT_FAILED
REFUND_PENDING
REFUNDED
DELIVERY_FAILED

Create a validated state-transition system.

Record:
- Order creation time.
- Restaurant acceptance time.
- Preparation start time.
- Ready time.
- Dispatch time.
- Delivery completion time.

Customers must see understandable status updates.

Restaurants must receive an alert when an order is placed.

Administrators must be able to inspect the full order history.

## 7. DATABASE DESIGN

Design a normalized PostgreSQL database.

Initial entities:

- profiles
- roles
- restaurants
- restaurant_users
- restaurant_hours
- delivery_zones
- addresses
- menu_categories
- products
- product_images
- orders
- order_items
- payments
- payment_events
- commissions
- merchant_settlements
- reviews
- complaints
- notifications
- audit_logs
- promotions

Requirements:

- Use UUID primary keys.
- Use created_at and updated_at timestamps.
- Apply appropriate foreign keys.
- Add useful database indexes.
- Use decimal/numeric types for monetary amounts.
- Store currency explicitly.
- Store historical product prices in order_items.
- Preserve the agreed order subtotal, delivery fee, discount and commission.
- Never recalculate historical orders from current menu prices.
- Prevent duplicate order submission.
- Make order creation transactional.
- Track payment reconciliation.
- Implement appropriate data retention policies.

## 8. FINANCIAL LOGIC

Standard commission: 10%.

Commission calculation:

Commission = Eligible food subtotal × 10%.

Delivery fees are separate and initially belong to the restaurant under the agreed delivery model.

Discounts must identify which party funds them.

Refunded or cancelled orders must have appropriate commission adjustments.

The system must support:
- Gross merchandise value.
- Platform commission.
- Merchant net food proceeds.
- Delivery charges.
- Payment fees.
- Refunds.
- Settlement status.

Do not treat GMV as platform revenue.

## 9. PAYMENT ARCHITECTURE

Build a payment abstraction layer.

Support these initial payment types:

1. CASH_ON_DELIVERY
2. ECOCASH
3. OTHER_DIGITAL_PROVIDER

For cash orders:
- Record cash as outstanding.
- Record the responsible collecting party.
- Allow authorized confirmation of cash collection.
- Maintain an auditable record.

For digital orders:
- Create a payment intent.
- Redirect or initiate payment through the approved provider.
- Verify payment server-side.
- Record provider references.
- Process callbacks/webhooks securely.
- Support reconciliation.
- Handle failed, pending and reversed transactions.

Never:
- Trust frontend payment success messages.
- Trust screenshots.
- Store customer PINs.
- Store card CVV details.
- Expose API secrets.
- Mark a digital transaction as paid without verification.

Implement payment providers only when valid sandbox credentials and documentation are supplied.

## 10. SECURITY REQUIREMENTS

Security is a priority.

Implement:

- Supabase Row Level Security.
- Role-based access control.
- Server-side validation.
- Input sanitization.
- Secure authentication.
- Protected administrator routes.
- Rate limiting where appropriate.
- Audit logging.
- Secure file uploads.
- Environment variables for secrets.
- Server-side payment verification.
- Protection against unauthorized merchant access.

Never put service-role credentials in frontend code.

Inspect every database table for appropriate RLS policies.

Do not rely solely on frontend route protection.

Include a security review before launch.

## 11. USER INTERFACE AND BRAND

Brand: Zimbo Eats.

Desired personality:
- Modern.
- Trustworthy.
- Convenient.
- Friendly.
- Local but internationally competitive.
- Simple enough for ordinary smartphone users.

Design direction:
- Clean food-commerce interface.
- Strong food photography.
- Clear product cards.
- Easy navigation.
- Fast checkout.
- Mobile-first layouts.
- Accessible typography.

Avoid:
- Overloaded dashboards.
- Unnecessary animations.
- Excessive gradients.
- Generic template appearance.
- Complex registration processes.

The design should feel like a professional commercial product, not a student project.

## 12. CORPORATE ORDERING

Design the database and architecture to support future corporate customers.

Do not overbuild this in the initial MVP.

Future features:
- Business accounts.
- Group ordering.
- Scheduled lunches.
- Bulk orders.
- Corporate invoices.
- Order histories.
- Approved business payment arrangements.

## 13. PERFORMANCE AND RELIABILITY

The platform must:

- Work well on low-to-mid-range Android devices.
- Be responsive on desktop and mobile.
- Optimize product images.
- Support slow mobile internet connections.
- Display meaningful loading states.
- Handle network interruptions.
- Prevent duplicate orders.
- Display useful error messages.
- Have proper empty states.
- Maintain reliable order records.

Implement basic monitoring and error logging.

## 14. TESTING REQUIREMENTS

Create automated tests for:

- Customer registration.
- Merchant registration.
- Merchant approval.
- Product creation.
- Product price updates.
- Cart calculations.
- Checkout.
- Order creation.
- Restaurant order acceptance.
- Order status transitions.
- Commission calculations.
- Payment verification.
- Refund handling.
- Role permissions.
- RLS policies.
- Duplicate order prevention.

Perform manual testing on mobile browsers.

## 15. DEVELOPMENT METHODOLOGY

DO NOT immediately generate the entire application.

Follow these stages:

STAGE 1: DISCOVERY
- Inspect the existing development environment.
- Confirm available dependencies.
- Identify project constraints.
- Produce a detailed product requirements document.
- Identify missing decisions.

STAGE 2: ARCHITECTURE
- Produce a system architecture.
- Design database schema.
- Define API interfaces.
- Design authentication and permissions.
- Define payment workflows.
- Produce a development roadmap.

STAGE 3: UI/UX
- Produce wireframes.
- Design customer workflows.
- Design merchant workflows.
- Design admin workflows.
- Obtain approval before extensive implementation.

STAGE 4: CORE DEVELOPMENT
- Build project structure.
- Implement database.
- Implement authentication.
- Implement customer application.
- Implement merchant dashboard.
- Implement admin dashboard.

STAGE 5: ORDER AND PAYMENT LOGIC
- Implement order lifecycle.
- Implement commission calculations.
- Implement cash payment workflow.
- Build digital payment adapters.
- Implement reconciliation.

STAGE 6: TESTING
- Run automated tests.
- Review database permissions.
- Test mobile experience.
- Test failure scenarios.
- Fix identified issues.

STAGE 7: PILOT PREPARATION
- Prepare production deployment.
- Prepare monitoring.
- Prepare merchant onboarding.
- Prepare support workflows.
- Prepare backup and recovery procedures.

## 16. IMPORTANT DEVELOPMENT RULES

1. Never invent successful integrations.
2. Never use fake payment confirmations in production.
3. Never expose secrets.
4. Never skip security policies.
5. Never assume merchants have approved their listings.
6. Never create unnecessary features outside MVP scope.
7. Maintain clean, reusable code.
8. Document significant architectural decisions.
9. Maintain database migrations.
10. Keep a development progress log.
11. Do not silently change agreed business requirements.
12. Explain major technical trade-offs before making irreversible decisions.

## 17. REQUIRED DELIVERABLES

Before full implementation, produce:

1. Product Requirements Document.
2. System Architecture Document.
3. Database Entity Relationship Diagram.
4. User Journey Diagrams.
5. API Specification.
6. Security Plan.
7. UI/UX Wireframes.
8. Development Roadmap.
9. Testing Strategy.
10. Deployment Plan.

Then implement the application in controlled, testable phases.

## 18. FINAL PRODUCT GOAL

Deliver a working, secure and commercially usable MVP of Zimbo Eats.

The initial release must allow real customers to discover real participating restaurants, place real orders, and receive those orders through restaurant-managed delivery.

The first objective is to prove the marketplace in Chinhoyi.

Do not optimize for impressive code volume.

Optimize for a working business.
