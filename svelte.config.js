/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
  compilerOptions: {
    // The phone layout changes how tables are displayed, and browsers then drop their table roles. So the roles are written out.
    warningFilter: (warning) => warning.code !== 'a11y_no_redundant_roles',
  },
}
