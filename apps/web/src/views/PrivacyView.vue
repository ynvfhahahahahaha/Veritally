<script setup lang="ts">
import LegalLayout from '@/components/LegalLayout.vue';
</script>

<template>
  <LegalLayout>
    <article class="legal-card">
      <h1 class="legal-title">隐私政策</h1>
      <p class="legal-meta">更新日期：2026 年 10 月 29 日　|　生效日期：2026 年 10 月 29 日</p>

      <p class="legal-lead">
        我们深知个人信息对你的重要性，将依照《中华人民共和国个人信息保护法》《中华人民共和国网络安全法》
        等法律法规处理你的个人信息。本政策说明我们收集哪些信息、如何使用与保护，以及你享有的权利。
      </p>

      <section class="legal-section">
        <h2>一、我们收集的信息</h2>
        <p>1.1 <strong>账号信息</strong>：手机号码（用于注册、登录与账号安全校验）、密码、昵称（用于页面展示）。</p>
        <p>
          1.2 <strong>密码存储</strong>：你的密码仅以 bcrypt 加盐哈希形式保存，我们不存储也无法还原你的明文密码。
        </p>
        <p>
          1.3 <strong>你主动录入的业务数据</strong>：笔记与直播的名称、所属平台、发布时间、收支金额、
          费用节点、样品置换记录等。
        </p>
        <p>
          1.4 <strong>短信验证码</strong>：仅在你请求发送时生成，在服务器缓存 5 分钟后自动失效，
          同一号码 60 秒内不可重复获取。
        </p>
        <p>
          1.5 <strong>设备与日志信息</strong>：IP 地址、访问时间、请求路径、浏览器类型等，
          用于安全风控、登录限流与故障排查。
        </p>
      </section>

      <section class="legal-section">
        <h2>二、我们如何使用这些信息</h2>
        <ul>
          <li>提供、维护与改进本服务；</li>
          <li>完成身份验证、账号安全校验与登录限流；</li>
          <li>排查故障、统计服务运行情况；</li>
          <li>依法配合监管部门的合法要求。</li>
        </ul>
        <p>我们不会将你的个人信息用于本政策未载明的其他用途。</p>
      </section>

      <section class="legal-section">
        <h2>三、本地存储的使用</h2>
        <p>
          为保持登录状态，我们会在你的浏览器本地存储（localStorage）中保存登录凭证。
          清除浏览器数据会同时清除凭证，届时需要重新登录。
        </p>
      </section>

      <section class="legal-section">
        <h2>四、信息的共享、转让与公开披露</h2>
        <p>
          4.1 为向你发送注册验证码，我们需要将你的手机号码提供给短信服务提供商，
          其仅可在完成验证码发送的目的范围内使用。
        </p>
        <p>
          4.2 除上述情形及法律法规明确要求外，我们不会向任何第三方出售、出租或共享你的个人信息，
          也不会公开披露你的个人信息。
        </p>
        <p>
          4.3 因合并、分立、解散等原因需要转移个人信息的，我们会告知你接收方信息，
          并要求接收方继续受本政策约束。
        </p>
      </section>

      <section class="legal-section">
        <h2>五、信息的存储</h2>
        <p>5.1 你的个人信息存储于中华人民共和国境内。</p>
        <p>
          5.2 存储期限为你的账号存续期间。你注销账号后，我们将在合理期限内删除或匿名化处理你的个人信息，
          法律法规另有规定的除外。
        </p>
      </section>

      <section class="legal-section">
        <h2>六、你的权利</h2>
        <p>
          你有权查询、更正、补充、删除你的个人信息，有权撤回同意与注销账号。
          当前版本中，你可以通过下方联系方式提交上述请求，我们将在 15 个工作日内处理并反馈。
        </p>
      </section>

      <section class="legal-section">
        <h2>七、未成年人保护</h2>
        <p>
          若你未满 14 周岁，请在监护人陪同下阅读本政策，并在取得监护人同意后使用本服务。
          我们不会主动收集未成年人的个人信息；如发现在未获得监护人同意的情况下收集了未成年人信息，
          我们会尽快删除。
        </p>
      </section>

      <section class="legal-section">
        <h2>八、信息安全</h2>
        <p>
          我们采取密码哈希存储、数据库访问控制、传输加密、登录失败限流等措施保护你的信息。
          但请注意，互联网环境并非绝对安全，请妥善保管账号密码。
        </p>
      </section>

      <section class="legal-section">
        <h2>九、本政策的更新</h2>
        <p>
          本政策更新后将在本页面公布并标注更新日期。若涉及你权利的重大变更，
          我们会以站内公告等方式另行提示。
        </p>
      </section>

      <section class="legal-section">
        <h2>十、联系我们</h2>
        <p>如对本政策或你的个人信息有任何疑问、投诉或请求，可通过以下方式联系我们：</p>
        <p class="legal-contact">邮箱：【上线前请填写联系邮箱】</p>
      </section>
    </article>
  </LegalLayout>
</template>
