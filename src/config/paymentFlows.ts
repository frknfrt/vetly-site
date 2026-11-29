/**
 * Vitrindeki ücretli kayıt (iyzico) akışı. Üretim derlemesinde varsayılan KAPALI, geliştirmede AÇIK.
 * Ödeme açıldığında derlemede VITE_SIGNUP_CHECKOUT_ENABLED=true verilir; ödeme formu kodu olduğu gibi durur.
 */
export function isSignupCheckoutEnabled(raw: string | undefined, isProductionBuild: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return !isProductionBuild;
}

export const SIGNUP_CHECKOUT_ENABLED = isSignupCheckoutEnabled(
  import.meta.env.VITE_SIGNUP_CHECKOUT_ENABLED, import.meta.env.PROD);
