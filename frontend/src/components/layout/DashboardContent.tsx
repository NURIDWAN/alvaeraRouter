import { Component, Suspense, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export class DashboardContent extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <Card className="space-y-3">
          <p role="alert" className="text-sm text-destructive">Halaman gagal dimuat.</p>
          <Button variant="outline" onClick={() => window.location.reload()}>Muat ulang aplikasi</Button>
        </Card>
      )
    }

    return (
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Memuat halaman…</p>}>
        {this.props.children}
      </Suspense>
    )
  }
}
