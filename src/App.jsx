import React from "react";
import { ToastContainer } from "react-toastify";
import { Toaster } from "react-hot-toast";
import AppRouter from "./router";

export default function App() {
  return (
    <>
      <AppRouter />
      <Toaster position="top-center" />
      <ToastContainer position="top-right" autoClose={3000} />
    </>
  );
}
