// Zero-backend Gumroad License Key verification for TableSnap Pro ($9.99 one-time).
// Works in both browser extension (chrome.storage.local) and standalone Web App (localStorage).

(function (globalScope) {
  const GUMROAD_PRODUCT_ID = "1cK4VHzfERlJi8-K_r4WNQ=="
  const GUMROAD_CHECKOUT_URL = "https://nicolastic1642.gumroad.com/l/tablesnap-pro"
  const STORAGE_KEY = "tablesnap_pro_license"

  async function verifyGumroadLicense(licenseKey, fetchImpl = fetch) {
    const trimmed = (licenseKey || "").trim()
    if (!trimmed) return { valid: false, error: "Please enter a license key." }

    const body = new URLSearchParams({
      product_id: GUMROAD_PRODUCT_ID,
      license_key: trimmed,
      increment_uses_count: "false",
    })
    const response = await fetchImpl("https://api.gumroad.com/v2/licenses/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.success) {
      return { valid: false, error: data?.message || "Invalid license key." }
    }
    if (data.purchase?.refunded || data.purchase?.chargebacked) {
      return { valid: false, error: "This license key has been refunded." }
    }
    return {
      valid: true,
      licenseKey: trimmed,
      email: data.purchase?.email || "",
      verifiedAt: new Date().toISOString(),
    }
  }

  async function getSavedLicense() {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const stored = await chrome.storage.local.get(STORAGE_KEY)
      return stored?.[STORAGE_KEY] || null
    }
    try {
      const raw = globalScope.localStorage?.getItem(STORAGE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch { return null }
  }

  async function saveLicense(info) {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: info })
      return
    }
    try { globalScope.localStorage?.setItem(STORAGE_KEY, JSON.stringify(info)) } catch {}
  }

  async function clearLicense() {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.remove(STORAGE_KEY)
      return
    }
    try { globalScope.localStorage?.removeItem(STORAGE_KEY) } catch {}
  }

  globalScope.TableSnapLicense = {
    GUMROAD_PRODUCT_ID,
    GUMROAD_CHECKOUT_URL,
    verifyGumroadLicense,
    getSavedLicense,
    saveLicense,
    clearLicense,
  }
})(typeof globalThis !== "undefined" ? globalThis : window)
