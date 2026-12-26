import { permanentRedirect } from "next/navigation";

/** The service index lives on the homepage. */
export default function ServicesIndex() {
  permanentRedirect("/#explore");
}
