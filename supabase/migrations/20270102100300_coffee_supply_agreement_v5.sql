-- Coffee Supply Agreement v5: $500 per brewer per month for new signers.
-- Preserve old template bodies, signatures, snapshots, and effective dates.
-- Owner review only; apply after compatible code is deployed, staging first.
BEGIN;
LOCK TABLE public.agreement_templates IN SHARE ROW EXCLUSIVE MODE;
DO $migration$
DECLARE
  expected_title constant text := 'Apex AI Vending — Equipment Loan & Beverage Supply Agreement';
  expected_html constant text := $html$
  <h1>Apex AI Vending — Equipment Loan &amp; Beverage Supply Agreement</h1>
  <p><em>the apex of retail innovation</em></p>

  <h2>1. Parties</h2>
  <p>This Equipment Loan and Beverage Supply Agreement ("Agreement") is entered into by and between Apex AI Vending ("Company") and the Customer identified on the signature page below.</p>

  <h2>2. Term</h2>
  <p>This Agreement has no fixed term. It remains in effect from the Effective Date until terminated by either party in writing.</p>

  <h2>3. Shipping, Installation &amp; Service Costs</h2>
  <p>Customer is responsible for all costs of shipping, installation, and service related to the Equipment. Company will coordinate logistics on Customer's behalf; costs will be invoiced to and paid by Customer.</p>

  <h2>4. Equipment Loan</h2>
  <p>Company agrees to provide Customer with beverage vending equipment ("Equipment") at no purchase cost, subject to the terms and conditions of this Agreement. The number of machines is specified on the signature page below. Title to the Equipment remains with Company throughout the duration of this Agreement.</p>

  <h2>5. Exclusive Product &amp; Supply Requirement</h2>
  <p>Customer agrees to purchase all beverage products for use in the Equipment exclusively from Company. Customer shall not use any third-party products in the Equipment without prior written consent from Company.</p>

  <h2>6. Minimum Purchase Requirement</h2>
  <p>Customer agrees to purchase a minimum of Five Hundred Dollars ($500.00) per brewer per month in beverage supplies from Company. Failure to meet this requirement may result in termination of this Agreement and removal of Equipment.</p>

  <h2>7. Product Usage Compliance</h2>
  <p>Customer shall use Company-supplied products in accordance with all applicable health, safety, and food service regulations. Customer shall maintain proper storage conditions for all beverage products.</p>

  <h2>8. Order Fulfillment Window</h2>
  <p>Company shall fulfill each order within thirty (30) days of receipt of the order, measured from order receipt to delivery.</p>

  <h2>9. Damaged Product</h2>
  <p>Any product damaged after delivery is the sole responsibility of Customer. No credit, replacement, or refund will be issued for product damaged in Customer's possession.</p>

  <h2>10. No Refunds</h2>
  <p>All sales of beverage products and supplies are final. No refunds will be issued.</p>

  <h2>11. Drop-Shipment to Direct Consumers</h2>
  <p>Where product is drop-shipped by Company directly to an end consumer at Customer's direction, that product is non-refundable to Customer, and Company retains responsibility for the fulfillment and delivery of that shipment to the end consumer.</p>

  <h2>12. Pricing</h2>
  <p>Company shall provide Customer with current pricing for all beverage products. Prices are subject to change with thirty (30) days written notice. Customer shall pay all invoices within thirty (30) days of receipt.</p>

  <h2>13. Termination</h2>
  <p>Either party may terminate this Agreement in writing at any time. Upon termination, Customer is responsible for shipping all Equipment back to Company at Customer's expense within fifteen (15) days of the termination date. Failure to return the Equipment within that window may result in Customer being invoiced for the Equipment's fair market replacement value.</p>

  <h2>14. Limitation of Liability</h2>
  <p>IN NO EVENT SHALL EITHER PARTY BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES. COMPANY'S TOTAL LIABILITY UNDER THIS AGREEMENT SHALL NOT EXCEED THE AMOUNTS PAID BY CUSTOMER IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM.</p>

  <h2>15. Governing Law</h2>
  <p>This Agreement shall be governed by and construed in accordance with the laws of the State in which the Equipment is located, without regard to conflict of law principles.</p>

  <h2>16. Entire Agreement</h2>
  <p>This Agreement constitutes the entire agreement between the parties concerning the subject matter hereof and supersedes all prior agreements, understandings, negotiations, and discussions, whether oral or written.</p>

  <h2>Acknowledgments</h2>
  <p>The Customer acknowledges each of the following by checking the corresponding boxes on the signature page:</p>
  <ul>
    <li>Customer agrees to the exclusive supply requirement.</li>
    <li>Customer acknowledges the minimum purchase requirement of $500 per brewer per month.</li>
    <li>Customer acknowledges responsibility for shipping, installation, and service costs, and for returning the Equipment at Customer's expense within fifteen (15) days of termination.</li>
  </ul>

  <h2>Electronic Records &amp; Signatures</h2>
  <p>The parties consent to conduct this transaction electronically. A typed name below constitutes a valid electronic signature under the E-SIGN Act and applicable state law.</p>
  $html$;
BEGIN
  INSERT INTO public.agreement_templates
    (agreement_type, version, title, effective_date, is_active, content_html, content_hash)
  VALUES
    ('coffee_supply', 5, expected_title, CURRENT_DATE, false, expected_html, encode(sha256(convert_to(expected_html, 'UTF8')), 'hex'))
  ON CONFLICT (agreement_type, version) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.agreement_templates WHERE agreement_type = 'coffee_supply' AND version = 5
      AND content_html = expected_html AND title = expected_title
  ) THEN
    RAISE EXCEPTION 'Coffee supply v5 already exists with different content; review instead of modifying a historical version';
  END IF;
  IF EXISTS (SELECT 1 FROM public.agreement_templates WHERE agreement_type = 'coffee_supply' AND version > 5 AND is_active) THEN
    RAISE EXCEPTION 'A newer coffee agreement is active; review before activating v5';
  END IF;

  UPDATE public.agreement_templates SET is_active = false
    WHERE agreement_type = 'coffee_supply' AND version <> 5 AND is_active;
  UPDATE public.agreement_templates SET is_active = true
    WHERE agreement_type = 'coffee_supply' AND version = 5 AND NOT is_active;

  IF (SELECT count(*) FROM public.agreement_templates WHERE agreement_type = 'coffee_supply' AND is_active) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one active coffee agreement';
  END IF;
END;
$migration$;
COMMIT;
