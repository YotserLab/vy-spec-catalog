# Spec (generated; do not edit)

**Backend-agnostic storefront SDK where shoppers browse catalog, manage cart and checkout while the platform backend supplies all commerce data through integration APIs.**  (size M)

**Users:** shopper: Anonymous visitor browsing catalog, cart and checkout without an account; customer: Registered shopper with a session who manages addresses, wishlist and order history; api_backend: Platform backend (Magento, Shopify, Vendure, custom) reached through VSF integration APIs

**Scope:** catalog browsing: product, category, facet, full-text search, content pages, store config and reviews; cart lifecycle: load, add, remove, quantity update, clear, coupon apply/remove; checkout data: shipping and billing details, shipping provider state and order placement; customer account: register, login, logout, profile update, password change and reset, addresses, order history, wishlist; platform plumbing: integration API client, extension hooks, Express middleware server, i18n redirects, log masking

**Out of scope:** business rules of any specific commerce backend (pricing, taxes, stock, payment capture live in integrations); theme UI components, pages and checkout orchestration UI (nuxt-theme-module templates); payment gateway integrations and webhook handling; PWA/service-worker caching behavior; multi-store administration and merchant back-office

## catalog (CAT) - Backend-agnostic catalog browsing composables for products, categories, facets, search, content, store config and reviews.
- **Product**: id, name, sku, price, stock, categories, variants, images
- **Category**: id, name, slug, children, products_count
- **FacetResult**: data, filters, pagination, sort
- **ContentPage**: id, slug, title, body, type
- **StoreConfig**: storeCode, currency, locale, defaultLanguage
- **Review**: id, product_id, rating, title, comment, author
- `CAT-R01` Catalog composables keep results in shared refs keyed by composable id, so each useProduct/useCategory/useSearch instance owns an isolated result set shared across the app.
- `CAT-R02` Product, category, facet, full-text, content, store-config and review queries each delegate to their dedicated platform API function with the caller-supplied params.
- `CAT-R03` Facet search accepts agnostic params (categorySlug, rootCatSlug, term, page, itemsPerPage, sort, filters) that the platform integration maps to its own facet model.
- `CAT-R04` Product search params support perPage, page, sort, term and filters plus arbitrary backend-specific keys.
- `CAT-R05` Every catalog operation forwards an optional customQuery object verbatim to the platform layer.
- `CAT-R06` Each catalog composable exposes a shared loading flag and a per-operation error slot that is cleared on success and set on failure without throwing.
- `CAT-R07` Review submission delegates addReview to the platform and stores the returned review in the shared review result.
- `CAT-R08` Facet results are accumulated into a shared result object so repeated searches update the same facet state for SSR hydration.

**Stories:**
- `CAT-UC01` [P1] Shopper searches products by term and filters on a category page (CAT-R01, CAT-R02, CAT-R04, CAT-R05, CAT-R06)
  - Given a shopper on a category page, when they submit a search with term and filters, then the platform productsSearch is called and results populate the shared products ref
  - Given a failed platform search, when the error returns, then error.search is set and loading resets to false
- `CAT-UC02` [P1] Shopper filters catalog by facets such as price or attribute (CAT-R03, CAT-R05, CAT-R08)
  - Given facet params with categorySlug and filters, when facet search runs, then the platform facet search receives the agnostic params
  - Given a second facet search, when it completes, then the shared facet result reflects the latest response
- `CAT-UC03` [P2] Customer submits a product review (CAT-R02, CAT-R07, CAT-R06)
  - Given a signed-in customer, when they add a review with rating and comment, then addReview is delegated and the returned review is stored
  - Given a rejected review, when the platform returns an error, then error.addReview is set and loading resets
- `CAT-UC04` [P2] Shopper opens a CMS content page and store configuration (CAT-R02, CAT-R05, CAT-R06)
  - Given a content slug, when content search runs, then the platform content API returns the page into the shared content ref
  - Given store config load, when it completes, then currency and locale defaults come from the platform store API

## cart (CRT) - Shopping cart composable that delegates cart mutations to the platform backend while keeping a single shared cart state.
- **Cart**: id, items, coupons, totals, currency
- **CartItem**: id, product, quantity, price, subtotal
- `CRT-R01` The cart is stored in a shared ref keyed 'useCart-cart' so every useCart() call observes the same cart across the app.
- `CRT-R02` load() performs no platform call when a cart is already loaded; it returns a shallow copy of the current cart to trigger hydration.
- `CRT-R03` addItem, removeItem, updateItemQty and clear delegate to the platform API with the current cart and replace the cart with the returned cart.
- `CRT-R04` updateItemQty makes no platform call unless quantity is defined and greater than zero.
- `CRT-R05` applyCoupon and removeCoupon delegate to the platform and adopt the response's updatedCart field as the new cart.
- `CRT-R06` Each cart operation records failures in its own error slot, clears that slot on success and toggles a shared loading flag.
- `CRT-R07` isInCart delegates to the platform isInCart function with the current cart and the given product.
- `CRT-R08` Every cart operation forwards an optional customQuery to the platform layer.
- `CRT-R09` setCart allows external code to replace the cart state directly, used e.g. after order placement or cart recovery.

**Stories:**
- `CRT-UC01` [P1] Shopper adds a product to the cart and sees the updated totals (CRT-R01, CRT-R03, CRT-R06, CRT-R08)
  - Given an empty cart, when the shopper adds a product with quantity, then platform addItem is called and the returned cart replaces the shared cart
  - Given a platform failure, when addItem throws, then error.addItem is set and the cart is unchanged
- `CRT-UC02` [P1] Shopper applies a coupon code at checkout (CRT-R05, CRT-R06)
  - Given a cart with items, when a valid coupon code is applied, then the platform returns updatedCart and totals reflect the discount
  - Given an invalid coupon, when applyCoupon fails, then error.applyCoupon is set and the cart keeps its previous state
- `CRT-UC03` [P2] Shopper changes item quantity and removes items (CRT-R03, CRT-R04, CRT-R07)
  - Given a cart item, when quantity is updated to a positive number, then platform updateItemQty is called with the new quantity
  - Given quantity zero or undefined, when updateItemQty is invoked, then no platform call is made
  - Given a product in the cart, when isInCart is checked, then the platform determines membership
- `CRT-UC04` [P2] Shopper reloads the storefront and the cart is restored (CRT-R01, CRT-R02, CRT-R09)
  - Given a previously loaded cart, when load is called again, then no platform request is made and a copy of the cart is returned
  - Given a fresh session, when load runs with no cart, then the platform cart is fetched into the shared ref

## orders (ORD) - Checkout data composables for shipping/billing details, shipping provider state and order placement.
- **Order**: id, number, items, totals, status, placed_at
- **ShippingDetails**: firstName, lastName, street, city, postcode, country, phone
- **BillingDetails**: firstName, lastName, street, city, postcode, country, vatId
- **ShippingMethodState**: methods, selected, price, carrier
- `ORD-R01` useMakeOrder delegates order creation to the platform make function and stores the created order in a shared ref.
- `ORD-R02` Shipping details load and save delegate to the platform; save stores the returned shipping info as current state.
- `ORD-R03` Billing details follow the same load/save delegation pattern as shipping details with separate shared state.
- `ORD-R04` The shipping provider composable keeps provider state in a shared ref passed by reference to platform load/save, and setState replaces it locally.
- `ORD-R05` The checkout composable aggregates payment methods, shipping methods, personal/shipping/billing details, chosen methods and placeOrder into one interface.
- `ORD-R06` Each checkout step exposes shared loading and per-step error slots following the same capture-don't-throw pattern.

**Stories:**
- `ORD-UC01` [P1] Shopper fills shipping and billing details during checkout (ORD-R02, ORD-R03, ORD-R06)
  - Given checkout step one, when the shopper saves shipping details, then platform save is called and the returned info becomes the shipping state
  - Given a save failure, when the platform errors, then the step error slot is set and loading resets
- `ORD-UC02` [P1] Shopper selects a shipping method and places the order (ORD-R01, ORD-R04, ORD-R05)
  - Given available shipping methods, when the shopper picks one, then the shipping provider state holds the chosen method
  - Given completed checkout data, when placeOrder runs, then platform make creates the order and it is stored for the confirmation page
- `ORD-UC03` [P2] Shopper reviews payment and shipping methods before paying (ORD-R05, ORD-R06)
  - Given a checkout in progress, when methods load, then paymentMethods and shippingMethods refs are populated from the platform
  - Given chosen methods, when the shopper confirms, then the checkout state carries them into order placement

## account (ACC) - Customer account composables for authentication, profile, password reset, addresses, order history and wishlist.
- **Customer**: id, email, firstName, lastName, isAuthenticated
- **ShippingAddress**: id, firstName, lastName, street, city, postcode, country, phone, isDefault
- **BillingAddress**: id, firstName, lastName, street, city, postcode, country, vatId, isDefault
- **Wishlist**: id, items
- **OrderHistoryEntry**: id, number, status, totals, placed_at
- **PasswordReset**: resetPasswordResult, setNewPasswordResult
- `ACC-R01` The customer is stored in a shared ref keyed 'useUser-user' and isAuthenticated is derived as Boolean of that ref.
- `ACC-R02` register, login and updateUser store the platform-returned customer; logout calls the platform then clears the customer only on success.
- `ACC-R03` Every user operation resets all error slots before invoking the platform so stale errors never leak between operations.
- `ACC-R04` changePassword masks the current and new passwords in debug logs, keeping only first and last characters of strings.
- `ACC-R05` Password recovery is two-step: request(email) calls the platform reset, then setNew(tokenValue, newPassword) completes it, each with its own error slot.
- `ACC-R06` Shipping and billing addresses support add, update, delete and setDefaultAddress delegated to the platform, with addresses masked in debug logs.
- `ACC-R07` Address getter helpers normalize fields such as default address, totals, name parts and contact details across platforms.
- `ACC-R08` Order history search delegates to the platform with optional id, page and perPage params.
- `ACC-R09` The wishlist mirrors cart semantics: shared ref, add/remove/clear/load/isInWishlist, and load is a no-op once a wishlist is loaded.

**Stories:**
- `ACC-UC01` [P1] Shopper registers or logs in and becomes an authenticated customer (ACC-R01, ACC-R02, ACC-R03)
  - Given valid credentials, when login succeeds, then the platform customer is stored and isAuthenticated becomes true
  - Given a failed login, when the platform rejects, then error.login is set and the customer stays null
- `ACC-UC02` [P1] Customer recovers access via email token (ACC-R05)
  - Given a registered email, when request is called, then the platform resetPassword runs and its result is stored
  - Given a valid token, when setNew is called with tokenValue and newPassword, then setNewPassword completes the reset
- `ACC-UC03` [P2] Customer manages shipping and billing addresses (ACC-R06, ACC-R07)
  - Given saved addresses, when the customer marks one default, then setDefaultAddress delegates to the platform and state updates
  - Given address fields from any platform, when getters run, then normalized values like default flag and totals are returned
- `ACC-UC04` [P2] Customer reviews past orders and manages wishlist (ACC-R08, ACC-R09)
  - Given order history, when search runs with page params, then platform orders are returned into the shared orders ref
  - Given a loaded wishlist, when load is called again, then no platform request is made

## platform (PLT) - Platform plumbing of the SDK: integration API client factory, extension hooks, Express middleware server, i18n redirects and log masking.
- **ApiClient**: api, client, settings, extensions
- **Integration**: name, apiClient, configuration, extensions, customQueries
- **MiddlewareServer**: routes, helmet, cors
- **LocaleRedirect**: path, targetLocale, redirectPath
- `PLT-R01` The API client factory builds a client per integration configuration and merges predefined and custom API methods into one callable surface.
- `PLT-R02` Extensions contribute beforeCreate and afterCreate hooks around client creation and beforeCall/afterCall hooks that wrap every API invocation's args and response.
- `PLT-R03` Extension-provided API methods are merged into the platform API so integrations can add custom endpoints.
- `PLT-R04` The Express middleware exposes POST /:integrationName/:functionName and returns 404 when the integration is not configured.
- `PLT-R05` A non-iterable request body is wrapped into a single-element array before the API function is invoked, and the platform response is sent back as-is.
- `PLT-R06` Errors are mapped to HTTP status by checking axios response.status, Apollo networkError (500) or code, then nested status/statusCode fields up to depth 3, defaulting to 500.
- `PLT-R07` Helmet is applied only when configured; JSON body parsing, cookies, CORS are enabled and x-powered-by is disabled.
- `PLT-R08` Locale redirect picks the target by path prefix, then locale cookie, then accepted languages, then default locale, and only redirects when auto-redirect is enabled and the target is not already in the path or the default.
- `PLT-R09` The debug logger masks sensitive values, keeping only the first and last character of strings and replacing other types with a fixed mask.

**Stories:**
- `PLT-UC01` [P1] Storefront calls a platform API through the middleware server (PLT-R01, PLT-R04, PLT-R05, PLT-R06)
  - Given a configured integration, when POST /integration/function arrives with a JSON body, then the platform API runs and its response is returned
  - Given an unconfigured integration name, when the route is hit, then a 404 with an explanatory message is returned
  - Given a platform error, when it propagates, then the agnostic status code mapper produces the HTTP status
- `PLT-UC02` [P1] Integration extends API behavior with hooks and custom methods (PLT-R02, PLT-R03)
  - Given an extension with beforeCall and afterCall hooks, when any API function runs, then args and response pass through the hooks
  - Given an extension exposing new API methods, when the client is created, then those methods are callable like platform ones
- `PLT-UC03` [P2] Shopper is redirected to their preferred locale (PLT-R08)
  - Given a path without locale and auto-redirect enabled, when cookie or accepted language matches a non-default locale, then the shopper is redirected to /locale/path
  - Given the default locale as target, when redirect is evaluated, then no redirect occurs
- `PLT-UC04` [P3] Developer inspects debug logs without leaking secrets (PLT-R09)
  - Given a password or token logged at debug level, when the mask runs, then only first and last characters remain visible

## Non-functional
- `NF01` Composable state uses shared refs keyed by name so every useX() call in the app observes the same value and SSR can hydrate it.
- `NF02` Platform calls never throw to callers; failures are captured in per-operation error slots and loading flags always reset.
- `NF03` Every platform-facing function accepts an optional customQuery escape hatch forwarded verbatim to the integration.
- `NF04` The SDK is backend-agnostic; all commerce behavior is delegated to pluggable platform API factories.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 55fd24b on branch develop (main branch only contains a README redirect); coverage is partial and limited to packages/core, packages/middleware and locale/i18n utilities.
- `A02` Checkout orchestration (choosing payment/shipping methods, placing the order step by step) lives in storefront themes and is only abstracted here through the checkout composable contract.

## Constraints
- **team**: Vue Storefront / Alokai open-source community
- **deadline**: na: SDK released on maintainer schedule
- **budget_monthly**: na: open-source library without hosted infrastructure
- **infra_allowed**: ['Node.js runtime for the Express middleware', 'any supported platform backend (Magento, Shopify, Vendure, custom)', 'static or SSR hosting via consuming Nuxt storefront']
- **infra_forbidden**: ['mandatory specific commerce backend', 'mandatory server-side database for the SDK']

## Technical plan
- **language**: TypeScript monorepo (packages/core composables, packages/middleware, Nuxt modules)
- **state**: Vue 3 Composition API composables backed by shared refs keyed by name
- **integrations**: pluggable platform API factories (axios/GraphQL clients per commerce backend)
- **middleware**: Express server exposing POST /:integrationName/:functionName as a generic bridge
- **ssr**: Nuxt modules for storefront themes, locale redirects and shared-state hydration
- `D01` Keep the SDK headless: every commerce operation delegates to a pluggable platform API factory
  - because: NF04 requires backend-agnostic behavior; catalog, cart, checkout and account rules all terminate in integration calls
  - rejected: bundling business rules of any specific commerce backend into core
  - accepted_loss: the SDK alone cannot render a storefront; themes and integrations must be composed by the consumer
  - revisit_when: a reference backend becomes part of the distributed package
- `D02` Store composable state in shared refs keyed by composable id
  - because: NF01 gives every useX() call one observable state and lets SSR hydrate the same refs
  - rejected: per-call local state or a global store library
  - accepted_loss: state is module-scoped, so tests and multi-store setups must manage keys carefully
  - revisit_when: multi-tenant storefronts need isolated state namespaces
- `D03` Never throw platform errors to callers; capture them in per-operation error slots and reset loading flags
  - because: NF02 keeps UI flows resilient when backends fail or return partial data
  - rejected: letting axios/Apollo exceptions propagate to components
  - accepted_loss: callers must check error slots instead of try/catch
  - revisit_when: a typed error contract replaces the slot pattern
- `D04` Forward an optional customQuery verbatim to the platform layer on every operation
  - because: NF03 lets integrations expose backend-specific parameters without changing the SDK surface
  - rejected: normalizing all backend params into one agnostic schema
  - accepted_loss: type safety for backend-specific keys is the integration's responsibility
  - revisit_when: a generated typed params layer covers all supported backends
- `D05` Bridge HTTP calls through a generic Express middleware route POST /:integrationName/:functionName
  - because: PLT-R04..R06 show upstream exposes one middleware that dispatches to configured integrations with normalized error-to-status mapping
  - rejected: per-endpoint REST routes or a GraphQL gateway in the middleware
  - accepted_loss: the middleware is a thin dispatcher and offers no request validation of its own
  - revisit_when: middleware needs auth, rate limiting or schema validation

## Data model
- **Customer**: id, email, firstName, lastName, isAuthenticated
- **ShippingAddress**: id, firstName, lastName, street, city, postcode, country, phone, isDefault
- **BillingAddress**: id, firstName, lastName, street, city, postcode, country, vatId, isDefault
- **Wishlist**: id, items
  - items -> Product (many-to-many)
- **OrderHistoryEntry**: id, number, status, totals, placed_at
  - number -> Order (one-to-one)
- **PasswordReset**: resetPasswordResult, setNewPasswordResult
- **Cart**: id, items, coupons, totals, currency
  - items -> CartItem (one-to-many)
- **CartItem**: id, product, quantity, price, subtotal
  - product -> Product (many-to-one)
- **Product**: id, name, sku, price, stock, categories, variants, images
  - categories -> Category (many-to-many)
- **Category**: id, name, slug, children, products_count
  - children -> Category (one-to-many)
- **FacetResult**: data, filters, pagination, sort
- **ContentPage**: id, slug, title, body, type
- **StoreConfig**: storeCode, currency, locale, defaultLanguage
- **Review**: id, product_id, rating, title, comment, author
  - product_id -> Product (many-to-one)
- **Order**: id, number, items, totals, status, placed_at
  - shipping -> ShippingDetails (one-to-one)
  - billing -> BillingDetails (one-to-one)
  - shippingMethod -> ShippingMethodState (one-to-one)
- **ShippingDetails**: firstName, lastName, street, city, postcode, country, phone
- **BillingDetails**: firstName, lastName, street, city, postcode, country, vatId
- **ShippingMethodState**: methods, selected, price, carrier
- **ApiClient**: api, client, settings, extensions
- **Integration**: name, apiClient, configuration, extensions, customQueries
  - apiClient -> ApiClient (many-to-one)
- **MiddlewareServer**: routes, helmet, cors
  - routes -> Integration (many-to-many)
- **LocaleRedirect**: path, targetLocale, redirectPath

## Contracts
- Contract `platform_api_calls` [http] platform -> catalog -> cart -> orders -> account (CAT-R02, CAT-R03, CAT-R04, CRT-R02, CRT-R03, CRT-R05, ORD-R01, ORD-R02, ORD-R03, ACC-R02, ACC-R05, ACC-R06, ACC-R08, ACC-R09)
  - idempotency: mutations are delegated verbatim; idempotency is the platform backend's responsibility, the SDK only replaces state with the returned object
- Contract `custom_query_escape_hatch` [http] platform -> catalog -> cart (CAT-R05, CRT-R08)
  - idempotency: customQuery is forwarded unchanged on every call, so retry semantics equal the underlying platform call
- Contract `integration_extension_hooks` [event] platform -> integration extensions (hooks) (PLT-R02, PLT-R03)
  - idempotency: hooks wrap each invocation once; extensions must be idempotent if the platform call is retried
  - on_failure: hook errors propagate into the operation's error slot like any platform failure
- Contract `middleware_dispatch` [http] platform -> external storefront HTTP clients via middleware (PLT-R04, PLT-R05, PLT-R06, PLT-R07)
  - idempotency: POST dispatch forwards the body as a single-element array when non-iterable; retries hit the platform with the same payload

---
Gate status: OK
