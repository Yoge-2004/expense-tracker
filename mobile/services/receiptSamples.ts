/**
 * @file receiptSamples.ts
 * @description Built-in realistic sample receipts for one-tap Receipt OCR testing (SRP).
 */

import { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';

export const SAMPLE_RECEIPTS: Array<{
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  text: string;
}> = [
  {
    name: 'Supermarket Grocery Bill',
    icon: 'cart-outline',
    text: `TRADER JOE'S MARKET
Store #542 - 1200 Market Street
Date: 2026-10-14
Fresh Organic Milk 1L       ₹64.00
Farm Brown Eggs (12pk)      ₹120.00
Whole Wheat Sourdough Bread ₹75.00
Ripe Avocados (4pk)         ₹160.00
Greek Yogurt 500g           ₹135.00
Sub Total: ₹554.00
CGST @ 2.5%: ₹13.85
SGST @ 2.5%: ₹13.85
Total Tax: ₹27.70
Discount Coupon: -₹30.00
Grand Total: ₹551.70
Paid by Credit Card: ₹551.70
Thank you for shopping local!`,
  },
  {
    name: 'Coffee & Cafe Receipt',
    icon: 'cafe-outline',
    text: `STARBUCKS COFFEE
Terminal 2 Concourse B
Date: 2026-10-15
1x Grande Caramel Macchiato  ₹375.00
1x Blueberry Cream Muffin    ₹240.00
Subtotal: ₹615.00
CGST (2.5%): ₹15.38
SGST (2.5%): ₹15.38
Total Tax: ₹30.76
Grand Total: ₹645.76
Merchant: Starbucks Coffee Pvt Ltd`,
  },
  {
    name: 'Fuel / Petrol Station',
    icon: 'car-outline',
    text: `SHELL PETROLEUM STATION
NH-48 Highway Express
Invoice Date: 2026-10-13
Product: Shell V-Power Petrol
Quantity: 24.50 L @ ₹104.20/L
Fuel Amount: ₹2,552.90
VAT (inclusive): ₹380.00
Total Amount Payable: ₹2,552.90
Vehicle Reg: KA-01-MJ-4021
Have a safe journey!`,
  },
  {
    name: 'Pharmacy / Health Bill',
    icon: 'medkit-outline',
    text: `APOLLO PHARMACY
Healthcare & Diagnostics
Date: 2026-10-12
Paracetamol 650mg (15 tab)   Rs. 45.00
Vitamin C + Zinc Chewable    Rs. 280.00
Cough Relief Syrup 100ml     Rs. 115.00
Sub Total: Rs. 440.00
GST @ 12%: Rs. 52.80
Discount: -Rs. 40.00
Net Amount Payable: Rs. 452.80
Payment Mode: UPI Approved`,
  },
  {
    name: 'Apparel & Shopping Invoice',
    icon: 'shirt-outline',
    text: `ZARA FASHION RETAIL
City Center Mall, Level 1
Invoice No: ZR-884210
Date: 2026-10-10
Slim Fit Chino Trousers     ₹2,490.00
Cotton Linen Casual Shirt   ₹1,890.00
Subtotal: ₹4,380.00
CGST 6%: ₹262.80
SGST 6%: ₹262.80
Total Taxes: ₹525.60
Special Promotion Discount: -₹500.00
Grand Total: ₹4,405.60
Thank you for shopping at ZARA`,
  },
];
