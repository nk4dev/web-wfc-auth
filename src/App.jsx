import NFCGate from "./components/NFCGate.jsx";
import ProtectedDashboard from "./components/ProtectedDashboard.jsx";

export default function App() {
  return (
    <NFCGate>
      <ProtectedDashboard />
    </NFCGate>
  );
}
