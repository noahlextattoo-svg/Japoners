import React from 'react'
import { Plane, CheckCircle2 } from 'lucide-react'

export default function App() {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-6 text-center space-y-4">
        <div className="w-14 h-14 bg-sky-100 text-sky-600 rounded-full flex items-center justify-center mx-auto">
          <Plane className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-slate-800">Planificador de Viaje</h1>
        <p className="text-slate-600 text-sm">
          Estructura base conectada correctamente. Lista para añadir el acceso privado, presupuesto, maleta e itinerario.
        </p>
        <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full">
          <CheckCircle2 className="w-4 h-4" />
          Sistema operativo
        </div>
      </div>
    </div>
  )
}
