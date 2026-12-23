import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...nextCoreWebVitals,
  {
    rules: {
      // Consiglio di stile, non un errore: qui gli effetti leggono sorgenti
      // esterne (cookie, Firebase) che esistono solo nel browser.
      "react-hooks/set-state-in-effect": "off",
      // Segnala Date.now() anche dentro i gestori di eventi, dove è corretto.
      "react-hooks/purity": "off",
    },
  },
];

export default config;
