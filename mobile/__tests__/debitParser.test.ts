/**
 * @file debitParser.test.ts
 * @description Unit tests for `parseFinancialMessage` covering Indian/global SMS and UPI alerts,
 * non-financial/OTP exclusions, merchant extraction, bare/fallback amounts, and edge cases.
 */
import { parseFinancialMessage } from "../services/receipts/debitParser";

describe("DebitParser", () => {
  test("parses standard UPI debit message", () => {
    const msg = "Dear SBI User, your A/c ending 4589 debited by Rs 450.00 on 24-Sep-26 by UPI to Swiggy ref 987654321012";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(450);
    expect(res.currency).toBe("INR");
    expect(res.merchant).toBe("Swiggy");
    expect(res.accountTail).toBe("4589");
    expect(res.referenceNumber).toBe("987654321012");
  });

  test("parses HDFC card purchase debit message", () => {
    const msg = "Alert: You have spent INR 1,250.50 on HDFC Bank Card ending 8812 at AMAZON INDIA on 2026-09-24:14:20:10. Avl bal: INR 45,000.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(1250.50);
    expect(res.currency).toBe("INR");
    expect(res.merchant).toBe("AMAZON INDIA");
    expect(res.accountTail).toBe("8812");
  });

  test("parses ICICI bank notification with rupee symbol and balance", () => {
    const msg = "ICICI Bank Alert: ₹850.00 debited from A/c XX5678 on 15-Oct-26 towards Zomato. Avbl Bal: ₹12,450.00.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(850);
    expect(res.currency).toBe("INR");
    expect(res.merchant).toBe("Zomato");
    expect(res.accountTail).toBe("5678");
  });

  test("parses international USD transaction", () => {
    const msg = "Chase Alert: Your card ending 1024 was charged $42.50 at Target Store on 14-Oct-2026.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(42.50);
    expect(res.currency).toBe("USD");
    expect(res.merchant).toBe("Target Store");
    expect(res.accountTail).toBe("1024");
  });

  test("parses European EUR subscription payment", () => {
    const msg = "N26: €14.99 paid to Netflix via Direct Debit on 12-Oct-2026.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(14.99);
    expect(res.currency).toBe("EUR");
    expect(res.merchant).toBe("Netflix");
  });

  test("parses credit / salary alert", () => {
    const msg = "Your a/c no. xx1234 is credited by Rs. 50,000.00 on 24-Sep-26 by transfer from ACME Corp. Ref 11223344.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("CREDIT");
    expect(res.amount).toBe(50000);
    expect(res.accountTail).toBe("1234");
    expect(res.referenceNumber).toBe("11223344");
  });

  test("ignores non-financial OTP or conversational message", () => {
    const msg = "Your OTP for login is 482910. Please do not share it with anyone.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(false);
    expect(res.direction).toBe("UNKNOWN");
    expect(res.amount).toBeNull();
  });

  test("rejects purchase OTP as non-executed transaction", () => {
    const msg = "Dear SBI User, OTP for your purchase of Rs 450.00 at Swiggy is 987654. Do not share with anyone.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(false);
    expect(res.direction).toBe("UNKNOWN");
    expect(res.amount).toBeNull();
  });

  test("rejects declined or failed transaction", () => {
    const msg = "Alert: Txn of Rs 1,200 at Shell Petrol was declined due to card block.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(false);
    expect(res.direction).toBe("UNKNOWN");
    expect(res.amount).toBeNull();
  });

  test("rejects credit card bill due reminder", () => {
    const msg = "Your credit card bill of Rs 5,400 is due on 28-Oct. Pay now to avoid late charges.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(false);
    expect(res.direction).toBe("UNKNOWN");
    expect(res.amount).toBeNull();
  });

  test("rejects payment request or mandate creation", () => {
    const msg = "User Rahul has requested payment of Rs 500 via UPI. Click to approve.";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(false);
    expect(res.direction).toBe("UNKNOWN");
    expect(res.amount).toBeNull();
  });

  test("parses Google Pay UPI push notification", () => {
    const msg = "Paid ₹150.00 to Chai Point using HDFC Bank A/c xx1234";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(150);
    expect(res.merchant).toBe("Chai Point");
    expect(res.accountTail).toBe("1234");
  });

  test("parses PhonePe UPI push notification", () => {
    const msg = "Paid ₹340 to Fresh Fruits successfully";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(340);
    expect(res.merchant).toBe("Fresh Fruits");
  });

  test("parses CRED UPI notification", () => {
    const msg = "Paid ₹1,200 for Swiggy with CRED";
    const res = parseFinancialMessage(msg);
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe("DEBIT");
    expect(res.amount).toBe(1200);
    expect(res.merchant).toBe("Swiggy");
  });

  test("parses Paytm payment wording, title+body currency trailing, USD, and OTP safety footers", () => {
    const paytm = parseFinancialMessage("Payment of ₹250 to FreshMenu successful");
    expect(paytm.isFinancial).toBe(true);
    expect(paytm.direction).toBe("DEBIT");
    expect(paytm.amount).toBe(250);
    expect(paytm.merchant).toBe("FreshMenu");

    const titleBody = parseFinancialMessage("Paid to Swiggy ₹450.00");
    expect(titleBody.isFinancial).toBe(true);
    expect(titleBody.direction).toBe("DEBIT");
    expect(titleBody.amount).toBe(450);
    expect(titleBody.merchant).toBe("Swiggy");

    const withOtpFooter = parseFinancialMessage("Rs 500 debited from a/c XX1234 for Amazon. Never share your OTP.");
    expect(withOtpFooter.isFinancial).toBe(true);
    expect(withOtpFooter.direction).toBe("DEBIT");
    expect(withOtpFooter.amount).toBe(500);
    expect(withOtpFooter.merchant).toBe("Amazon");

    const usdMsg = parseFinancialMessage("USD 18.50 charged at Netflix");
    expect(usdMsg.isFinancial).toBe(true);
    expect(usdMsg.direction).toBe("DEBIT");
    expect(usdMsg.amount).toBe(18.5);
    expect(usdMsg.currency).toBe("USD");
    expect(usdMsg.merchant).toBe("Netflix");
  });

  test("extracts clean merchants from UPI slash/hyphen/VPA formats and rejects account/amount noise", () => {
    const upiSlash = parseFinancialMessage("A/c XX1234 debited by Rs 450.00 on 19-Dec-26; Info: UPI/P2M/123456789/SWIGGY/YESB");
    expect(upiSlash.isFinancial).toBe(true);
    expect(upiSlash.merchant).toBe("SWIGGY");

    const upiHyphen = parseFinancialMessage("Rs 280.00 debited via UPI-Zomato-zomato@icici from A/c XX4321");
    expect(upiHyphen.isFinancial).toBe(true);
    expect(upiHyphen.merchant).toBe("Zomato");

    const vpaMerchant = parseFinancialMessage("Paid Rs 199.00 to VPA swiggy.pay@okicici using UPI");
    expect(vpaMerchant.isFinancial).toBe(true);
    expect(vpaMerchant.merchant).toBe("Swiggy Pay");

    const phoneVpa = parseFinancialMessage("Sent Rs 500.00 from Kotak A/c X1234 to 9876543210@ybl");
    expect(phoneVpa.isFinancial).toBe(true);
    expect(phoneVpa.merchant).toBeNull();

    const creditToAccount = parseFinancialMessage("INR 25,000.00 credited to your a/c XX9876. Avl bal INR 40,000.00");
    expect(creditToAccount.isFinancial).toBe(true);
    expect(creditToAccount.direction).toBe("CREDIT");
    expect(creditToAccount.merchant).toBeNull();

    const processorSuffix = parseFinancialMessage("Spent Rs 640.00 on Card xx8812 at SWIGGY*ORDER88 on 19-Dec-26");
    expect(processorSuffix.isFinancial).toBe(true);
    expect(processorSuffix.merchant).toBe("SWIGGY");
  });

  test("handles transferred, autopay, incoming payment received, and available limit context accurately", () => {
    const outgoingTransfer = parseFinancialMessage("Rs 500 transferred to Rahul via UPI");
    expect(outgoingTransfer.isFinancial).toBe(true);
    expect(outgoingTransfer.direction).toBe("DEBIT");
    expect(outgoingTransfer.amount).toBe(500);
    expect(outgoingTransfer.merchant).toBe("Rahul");

    const incomingTransfer = parseFinancialMessage("Rs 2,500 transferred to your A/c XX1234 via IMPS");
    expect(incomingTransfer.isFinancial).toBe(true);
    expect(incomingTransfer.direction).toBe("CREDIT");
    expect(incomingTransfer.amount).toBe(2500);

    const autopay = parseFinancialMessage("Rs 199 AutoPay for Netflix successful");
    expect(autopay.isFinancial).toBe(true);
    expect(autopay.direction).toBe("DEBIT");
    expect(autopay.amount).toBe(199);
    expect(autopay.merchant).toBe("Netflix");

    const autoDebit = parseFinancialMessage("Auto-debit of Rs 499 for Spotify processed");
    expect(autoDebit.isFinancial).toBe(true);
    expect(autoDebit.direction).toBe("DEBIT");
    expect(autoDebit.amount).toBe(499);
    expect(autoDebit.merchant).toBe("Spotify");

    const incomingPayment = parseFinancialMessage("Payment of Rs 500 received from Rahul");
    expect(incomingPayment.isFinancial).toBe(true);
    expect(incomingPayment.direction).toBe("CREDIT");
    expect(incomingPayment.amount).toBe(500);

    const refundForPayment = parseFinancialMessage("Payment of Rs 299 at Amazon has been refunded to your account");
    expect(refundForPayment.isFinancial).toBe(true);
    expect(refundForPayment.direction).toBe("CREDIT");
    expect(refundForPayment.amount).toBe(299);

    const withAvailableLimit = parseFinancialMessage("Spent Rs 1,250 at Swiggy. Available limit is INR 50,000.00");
    expect(withAvailableLimit.isFinancial).toBe(true);
    expect(withAvailableLimit.direction).toBe("DEBIT");
    expect(withAvailableLimit.amount).toBe(1250);
  });

  test("handles empty input, unknown-direction tagged amounts, GBP, bare numbers, and fallback regex", () => {
    expect(parseFinancialMessage("").isFinancial).toBe(false);
    const taggedUnknown = parseFinancialMessage("Statement summary: Rs 999.00 on 19-Dec-26");
    expect(taggedUnknown.direction).toBe("UNKNOWN");
    expect(taggedUnknown.amount).toBe(999);
    const bare = parseFinancialMessage("Debited 250 from account 1234. Avl bal 5000");
    expect(bare.isFinancial).toBe(true);
    expect(bare.amount).toBe(250);
    const gbp = parseFinancialMessage("Card charged £19.99 at Tesco");
    expect(gbp.currency).toBe("GBP");
    expect(gbp.amount).toBe(19.99);
    const fallback = parseFinancialMessage("Amount: 350.50");
    expect(fallback.amount).toBe(350.5);
  });
});
