import { permanentRedirect } from "next/navigation";

/*
 * REV-02: featured placement can no longer be bought here (the self-serve
 * checkout was removed and the purchase endpoint is disabled). Featured
 * placement is arranged by the team, so old links go to the operator
 * directory instead of a page whose buttons can only fail.
 */
export default function BecomeFeaturedPage(): never {
  permanentRedirect("/browse-operators");
}
