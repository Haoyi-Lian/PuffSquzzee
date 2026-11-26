# Plush Shop Changelog

## 2026-11-26 Shop Visibility Fix

The shop renders immediately when selected or restored after a refresh. It opens at the top of the catalog and can display products while account records sync in the background.

## 2026-11-26 Initial Release

After signing in to PuffSqueeze, select **Shop** in the bottom navigation. The catalog displays two to five columns depending on screen width and supports category filtering and price sorting. Open a product to view its photo, description, and price, then add it to your cart.

| Product | Price |
| --- | ---: |
| Pumpkin Capybara | ¥88 |
| Nailong | ¥99 |
| Doraemon | ¥99 |
| Captain Bird | ¥65 |
| Cream Spaniel | ¥88 |

The first three products use supplied photos. Captain Bird and Cream Spaniel use existing PuffSqueeze companion artwork.

The cart supports quantity changes, item removal, and subtotal calculation. Cart data is stored per account in the current browser and persists after a refresh. This release covers browsing and cart management and supports English and Chinese interfaces. Deployment requires only a frontend update.

### Verification

- Verified that all five product cards render in the local browser and that the **Classic characters** filter displays only Doraemon.
- Opened the Pumpkin Capybara details and added the ¥88 plush to the cart. Increasing the quantity to two updated the subtotal to ¥176, and refreshing preserved both items.
- The TypeScript check and Vite production build passed.
