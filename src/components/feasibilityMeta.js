import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'

export const FEASIBILITY_META = {
  comfortable: {
    label: 'Comfortable',
    badgeClass: 'border-[#4ADE80]/35 bg-[#4ADE80]/12 text-[#4ADE80]',
    icon: CheckCircle2,
  },
  travel_intensive: {
    label: 'Travel-intensive',
    badgeClass: 'border-[#FBBF24]/35 bg-[#FBBF24]/12 text-[#FBBF24]',
    icon: AlertTriangle,
  },
  not_recommended: {
    label: 'Not recommended',
    badgeClass: 'border-[#FB7185]/35 bg-[#FB7185]/12 text-[#FB7185]',
    icon: XCircle,
  },
}
