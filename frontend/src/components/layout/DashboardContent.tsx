import { Component, Suspense, type ReactNode } from 'react'
import { Logo } from '@/components/gateway/Logo'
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
          <p role="alert" className="text-sm text-destructive">The page could not load.</p>
          <Button variant="outline" onClick={() => window.location.reload()}>Reload application</Button>
        </Card>
      )
    }

    return (
      <Suspense fallback={<div className="brand-loading" role="status"><Logo layout="symbol" decorative />Loading page…</div>}>
        {this.props.children}
      </Suspense>
    )
  }
}
