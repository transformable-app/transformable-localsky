'use client'

import { useEffect, useRef, useState } from 'react'
import type { SolarLighting } from '@/lib/localsky/solar'
import type { WebGLRenderer, PlaneGeometry, ShaderMaterial } from 'three'

const settings: Record<string, [number, number, number]> = {
  rain: [0.8, 0.72, 0],
  storm: [1, 1, 0],
  cloudy: [1, 0, 0],
  fog: [1, 0, 0],
  snow: [0.8, 0, 0],
  'partly-sunny': [0.75, 0, 0.55],
  sunny: [0, 0, 1],
}

// Layered clouds, rain streaks, and diffuse lighting without a visible sun or rays.
const fragmentShader = `
      precision mediump float;
      varying vec2 vUv;uniform float uTime;uniform float uAspect;uniform vec3 uWeather;uniform vec2 uLight;uniform vec2 uSun;uniform vec2 uCloudOffset;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
      float clouds(vec2 p){float a=.5;float n=0.;for(int i=0;i<3;i++){n+=a*noise(p);p=p*2.03+vec2(17.7,9.2);a*=.5;}return n;}
      void main(){
       vec2 uv=vUv;vec2 p=vec2(uv.x*uAspect,uv.y);float t=uTime;
       float bank=clouds((p-uCloudOffset)*2.5);
       float wisps=clouds((p-uCloudOffset*.8)*4.1);
       float mist=smoothstep(.28,.72,bank*.75+wisps*.35);
       // Stronger silhouettes and cool highlights keep clouds legible after sunset.
       float night=1.-uLight.x;
       float cloudMask=mix(mist,smoothstep(.20,.68,mist),night);
       // Partly cloudy uses brighter, defined patches instead of a faint haze.
       float partial=smoothstep(.2,.5,uWeather.z)*(1.-smoothstep(.7,.95,uWeather.z));
       cloudMask=mix(cloudMask,smoothstep(.18,.60,mist),partial);
       float cloudAlpha=cloudMask*uWeather.x*mix(.65,.82,night);
       vec3 nightSky=mix(vec3(.025,.045,.095),vec3(.07,.12,.20),uv.y);
       vec3 daySky=mix(vec3(.20,.36,.49),vec3(.12,.25,.38),uv.y);
       vec3 sky=mix(nightSky,daySky,uLight.x);
       float horizon=pow(1.-uv.y,2.)*uLight.y;
       sky=mix(sky,vec3(.72,.34,.22),horizon*.65);
       vec3 nightCloud=mix(vec3(.23,.30,.41),vec3(.39,.47,.59),wisps);
       vec3 cloudColor=mix(nightCloud,vec3(.66,.76,.82),uLight.x);
       cloudColor=mix(cloudColor,vec3(.82,.53,.38),uLight.y*.48);
       vec3 color=mix(sky,cloudColor,cloudAlpha);float alpha=1.;
       // A broad light wash follows the solar direction and slowly varies in strength.
       float wash=clamp(.55+(uv.x-.5)*(uSun.x-.5)*.5+uv.y*.25,0.,1.);
       float drift=.92+.08*sin(t*.045);
       float glow=wash*drift*.16*uWeather.z*uLight.x*(1.-mist*uWeather.x*.38);
       color=mix(color,vec3(1.,.86,.55),clamp(glow*3.,0.,1.));color+=vec3(1.,.78,.46)*glow;
       float rain=0.;
       for(int i=0;i<2;i++){
        float layer=float(i);vec2 q=p*vec2(52.+layer*34.,12.+layer*7.);
        q.x+=q.y*.17;vec2 id=floor(q);float seed=hash(vec2(id.x,layer+3.));
        float x=fract(q.x);float fall=fract(q.y+t*(2.8+layer*1.4)+seed*30.);
        float streak=(1.-smoothstep(.015,.055,abs(x-.5)))*smoothstep(.60,.99,fall);
        rain+=streak*step(.73,seed)*(.28+layer*.15);
       }
       color=mix(color,mix(vec3(.31,.44,.60),vec3(.70,.88,.98),uLight.x),min(rain*uWeather.y,1.));
       vec2 stars=p*180.;float star=step(.998,hash(floor(stars)))*(1.-smoothstep(.04,.18,length(fract(stars)-.5)));
       color+=vec3(.7,.8,1.)*star*(1.-uLight.x)*(1.-mist*uWeather.x);
       gl_FragColor=vec4(color,alpha);
      }`

export default function Atmosphere({
  enabled,
  condition,
  lighting,
  wind,
}: {
  enabled: boolean
  condition: string
  wind: { x: number; y: number }
  lighting: SolarLighting | null
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const conditionRef = useRef(condition)
  const lightingRef = useRef(lighting)
  useEffect(() => {
    lightingRef.current = lighting
  }, [lighting])
  const windRef = useRef(wind)
  useEffect(() => {
    windRef.current = wind
  }, [wind])
  const activeRef = useRef(false)
  const [active, setActive] = useState(false)

  useEffect(() => {
    conditionRef.current = condition
  }, [condition])
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      activeRef.current = enabled && !media.matches && !document.hidden
      setActive(activeRef.current)
    }
    update()
    media.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      media.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [enabled])

  useEffect(() => {
    const host = hostRef.current!
    let disposed = false
    let renderer: WebGLRenderer | undefined
    let geometry: PlaneGeometry | undefined
    let material: ShaderMaterial | undefined
    let frameID = 0
    let lastFrame = 0
    let elapsed = 0
    let onResize = () => {}
    const cleanup = () => {
      cancelAnimationFrame(frameID)
      window.removeEventListener('resize', onResize)
      host.removeEventListener('webglcontextlost', onContextLost, true)
      geometry?.dispose()
      material?.dispose()
      renderer?.dispose()
      renderer?.domElement.remove()
    }
    const onContextLost = (event: Event) => {
      event.preventDefault()
      disposed = true
      host.dataset.state = 'fallback'
      cleanup()
    }
    void import('three')
      .then((THREE) => {
        if (disposed) return
        try {
          const webgl = new THREE.WebGLRenderer({
            alpha: true,
            antialias: false,
            powerPreference: 'low-power',
          })
          renderer = webgl
          webgl.setClearColor(0x000000, 0)
          webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1))
          host.appendChild(webgl.domElement)
          const scene = new THREE.Scene()
          const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
          geometry = new THREE.PlaneGeometry(2, 2)
          const weather = new THREE.Vector3(...(settings[conditionRef.current] || settings.cloudy))
          const desired = weather.clone()
          const shader = new THREE.ShaderMaterial({
            transparent: true,
            depthTest: false,
            depthWrite: false,
            uniforms: {
              uTime: { value: 0 },
              uCloudOffset: { value: new THREE.Vector2() },
              uAspect: { value: 1 },
              uWeather: { value: weather },
              uLight: {
                value: new THREE.Vector2(
                  lightingRef.current?.daylight ?? 1,
                  lightingRef.current?.twilight ?? 0,
                ),
              },
              uSun: {
                value: new THREE.Vector2(
                  lightingRef.current?.sunX ?? 0.86,
                  lightingRef.current?.sunY ?? 0.92,
                ),
              },
            },
            vertexShader:
              'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
            fragmentShader,
          })
          material = shader
          scene.add(new THREE.Mesh(geometry, shader))
          onResize = () => {
            webgl.setSize(window.innerWidth, window.innerHeight)
            shader.uniforms.uAspect.value = window.innerWidth / window.innerHeight
            webgl.render(scene, camera)
          }
          host.addEventListener('webglcontextlost', onContextLost, true)
          window.addEventListener('resize', onResize)
          onResize()
          host.dataset.state = 'ready'
          const velocity = new THREE.Vector2(windRef.current.x, windRef.current.y)
          const targetVelocity = new THREE.Vector2()
          let previousLighting = lightingRef.current
          let previousCondition = conditionRef.current
          const tick = (now: number) => {
            if (disposed) return
            frameID = requestAnimationFrame(tick)
            if (now - lastFrame < 33) return
            const delta = Math.min((now - lastFrame) / 1000, 0.08)
            lastFrame = now
            const changed =
              previousLighting !== lightingRef.current || previousCondition !== conditionRef.current
            if (!activeRef.current && !changed) {
              host.dataset.state = 'paused'
              return
            }
            previousLighting = lightingRef.current
            previousCondition = conditionRef.current
            if (activeRef.current) {
              elapsed += delta
              targetVelocity.set(windRef.current.x, windRef.current.y)
              velocity.lerp(targetVelocity, 1 - Math.exp(-delta * 2))
              shader.uniforms.uCloudOffset.value.addScaledVector(velocity, delta)
            }
            const light = lightingRef.current
            shader.uniforms.uLight.value.set(light?.daylight ?? 1, light?.twilight ?? 0)
            shader.uniforms.uSun.value.set(light?.sunX ?? 0.86, light?.sunY ?? 0.92)
            desired.set(...(settings[conditionRef.current] || settings.cloudy))
            weather.lerp(desired, activeRef.current ? 0.09 : 1)
            shader.uniforms.uTime.value = elapsed
            webgl.render(scene, camera)
            host.dataset.state = activeRef.current ? 'animating' : 'paused'
            host.dataset.time = elapsed.toFixed(2)
            host.dataset.cloudX = shader.uniforms.uCloudOffset.value.x.toFixed(5)
            host.dataset.cloudY = shader.uniforms.uCloudOffset.value.y.toFixed(5)
          }
          frameID = requestAnimationFrame(tick)
        } catch {
          host.dataset.state = 'fallback'
          cleanup()
        }
      })
      .catch(() => {
        if (!disposed) host.dataset.state = 'fallback'
      })
    return () => {
      disposed = true
      cleanup()
    }
  }, [])

  return (
    <div
      ref={hostRef}
      className="weather-atmosphere"
      aria-hidden
      data-active={active}
      data-condition={condition}
    >
      {Array.from({ length: 18 }, (_, i) => (
        <i key={i} style={{ left: `${i * 5.7}%`, animationDelay: `${i * -0.31}s` }} />
      ))}
    </div>
  )
}
