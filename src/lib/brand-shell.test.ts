import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("brand refresh preserves navigation permissions and action wiring", () => {
  const shell = readFileSync("src/components/app-shell.tsx", "utf8");
  assert.match(shell, /visibleNavigationForRole\(user.role, user.permissions\)/);
  assert.match(shell, /action=\{logout\}/);
  assert.match(shell, /<DocumentPermissionsProvider/);
  assert.match(shell, /<BrandLogo/);
  const desktop = readFileSync("src/components/sidebar-navigation.tsx", "utf8");
  assert.match(desktop, /href=\{item.href\}/);
  assert.match(desktop, /aria-current=\{active \? "page" : undefined\}/);
});

test("mobile brand refresh retains portal, backdrop layers and scroll lock", () => {
  const mobile = readFileSync("src/components/mobile-navigation.tsx", "utf8");
  assert.match(mobile, /createPortal\(drawer, document.body\)/);
  assert.match(mobile, /z-\[90\]/);
  assert.match(mobile, /z-\[100\]/);
  assert.match(mobile, /h-\[100dvh\]/);
  assert.match(mobile, /document.body.style.overflow = "hidden"/);
  assert.match(mobile, /onClick=\{onClose\}/);
});

test("official existing logo is local and dashboard metrics retain their links", () => {
  assert.ok(readFileSync("public/iceberry-logo.png").length > 0);
  const logo = readFileSync("src/components/brand-logo.tsx", "utf8");
  assert.match(logo, /src="\/iceberry-logo.png"/);
  assert.match(logo, /alt="Iceberry"/);
  const dashboard = readFileSync("src/components/dashboard-metric-grid.tsx", "utf8");
  assert.match(dashboard, /metrics.map/);
  assert.match(dashboard, /href=\{metric.href\}/);
  assert.match(dashboard, /number.format\(metric.value\)/);
});
