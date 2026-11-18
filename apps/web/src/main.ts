import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import router from "./router";
import "./style.css";
import "vue-guarded-save/style.css";
import "vue-sonner/style.css";
import { i18n } from "./i18n";

createApp(App).use(createPinia()).use(router).use(i18n).mount("#app");
