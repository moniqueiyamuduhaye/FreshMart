const test = require('node:test');
const assert = require('node:assert/strict');

function calculateLineTotal(price, quantity) {
  return Number(price) * quantity;
}

function validateSaleItems(items) {
  return Array.isArray(items) && items.length > 0 && items.every((item) => Number.isInteger(item.quantity) && item.quantity > 0);
}

test('calculateLineTotal computes a line total', () => {
  assert.equal(calculateLineTotal(850, 3), 2550);
});

test('validateSaleItems rejects empty and invalid item lists', () => {
  assert.equal(validateSaleItems([]), false);
  assert.equal(validateSaleItems([{ productId: 1, quantity: 0 }]), false);
  assert.equal(validateSaleItems([{ productId: 1, quantity: 2 }]), true);
});
